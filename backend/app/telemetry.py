"""Records what the backend is doing and streams it to visitors.

Everything in a Snapshot is broadcast to every visitor, so it must never contain anything a
visitor typed: route templates only, never raw paths, headers or addresses.
"""

import asyncio
import logging
import time
import uuid
from contextlib import suppress
from datetime import UTC, datetime

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .store import Store, StoreError

logger = logging.getLogger("uvicorn.error")

REQUESTS_KEY = "requests_total"
LAST_ROUTE_KEY = "last_route"
VISITORS_KEY = "visitors"
CHANGED_CHANNEL = "telemetry"

LEASE_SECONDS = 30
SEND_TIMEOUT_SECONDS = 2
MIN_BROADCAST_GAP_SECONDS = 0.1
RESUBSCRIBE_SECONDS = 5

UNCOUNTED_PATHS = {"/api/health"}
KNOWN_METHODS = {"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}


class StoreStatus(BaseModel):
    backend: str
    degraded: bool


class LastRoute(BaseModel):
    method: str
    path: str
    status: int
    duration_ms: float
    at: datetime


class Snapshot(BaseModel):
    uptime_seconds: float
    active_visitors: int
    requests_total: int
    last_route: LastRoute | None
    store: StoreStatus


class Telemetry:
    def __init__(self, store: Store, *, is_fallback: bool = False) -> None:
        self._store = store
        self._is_fallback = is_fallback
        self._started = time.monotonic()
        self._requests = 0
        self._visitors = 0
        self._last_route: LastRoute | None = None
        self._reachable = True

    async def record_request(self, method: str, path: str, status: int, duration_ms: float) -> None:
        route = LastRoute(
            method=method,
            path=path,
            status=status,
            duration_ms=round(duration_ms, 2),
            at=datetime.now(UTC),
        )
        with suppress(StoreError):
            await self._store.increment(REQUESTS_KEY)
            await self._store.set(LAST_ROUTE_KEY, route.model_dump_json())
            await self._store.publish(CHANGED_CHANNEL, "request")

    async def renew_visitors(self, visitor_ids: list[str]) -> None:
        with suppress(StoreError):
            await self._store.renew_leases(VISITORS_KEY, visitor_ids, LEASE_SECONDS)

    async def visitor_joined(self, visitor_id: str) -> None:
        with suppress(StoreError):
            await self._store.renew_leases(VISITORS_KEY, [visitor_id], LEASE_SECONDS)
            await self._store.publish(CHANGED_CHANNEL, "visitor")

    async def visitor_left(self, visitor_id: str) -> None:
        with suppress(StoreError):
            await self._store.release_lease(VISITORS_KEY, visitor_id)
            await self._store.publish(CHANGED_CHANNEL, "visitor")

    async def store_status(self) -> StoreStatus:
        try:
            await self._store.ping()
        except StoreError:
            return self._status(reachable=False)
        return self._status(reachable=True)

    async def snapshot(self) -> Snapshot:
        """Current figures, or the last known ones while the store is unreachable."""
        try:
            requests = int(await self._store.get(REQUESTS_KEY) or 0)
            last_route = await self._store.get(LAST_ROUTE_KEY)
            visitors = await self._store.count_leases(VISITORS_KEY)
        except StoreError:
            self._reachable = False
        else:
            self._reachable = True
            self._requests = requests
            self._visitors = visitors
            self._last_route = LastRoute.model_validate_json(last_route) if last_route else None
        return self.last_known()

    def last_known(self) -> Snapshot:
        """The latest figures with a current uptime, without touching the store."""
        return Snapshot(
            uptime_seconds=round(time.monotonic() - self._started, 3),
            active_visitors=self._visitors,
            requests_total=self._requests,
            last_route=self._last_route,
            store=self._status(reachable=self._reachable),
        )

    def _status(self, *, reachable: bool) -> StoreStatus:
        return StoreStatus(
            backend=self._store.backend, degraded=self._is_fallback or not reachable
        )


class TelemetryMiddleware:
    """Times each HTTP request and records it once the response has been sent."""

    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        status = 500

        async def capture_status(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        started = time.perf_counter()
        try:
            await self._app(scope, receive, capture_status)
        finally:
            duration_ms = (time.perf_counter() - started) * 1000
            path = getattr(scope.get("route"), "path", "unmatched")
            method = scope["method"] if scope["method"] in KNOWN_METHODS else "OTHER"
            if path not in UNCOUNTED_PATHS:
                telemetry: Telemetry = scope["app"].state.telemetry
                await telemetry.record_request(method, path, status, duration_ms)


class TelemetryHub:
    """Fans one snapshot out to every open socket, on each tick and after each change.

    The store is read only after a change event or lease renewal, never per tick or per
    visitor. Hosted Redis bills by command, so an idle page has to be nearly free.
    """

    def __init__(
        self, telemetry: Telemetry, store: Store, *, interval: float, max_connections: int
    ) -> None:
        self._telemetry = telemetry
        self._store = store
        self._interval = interval
        self._max_connections = max_connections
        self._open = 0
        self._sockets: dict[str, WebSocket] = {}
        self._changed = asyncio.Event()
        self._tasks: list[asyncio.Task[None]] = []

    def start(self) -> None:
        self._tasks = [
            asyncio.create_task(self._watch_for_changes()),
            asyncio.create_task(self._broadcast_forever()),
            asyncio.create_task(self._renew_visitors_forever()),
        ]

    async def stop(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)

    async def serve(self, socket: WebSocket) -> None:
        """Hold one visitor's connection open until they leave."""
        await socket.accept()
        if self._open >= self._max_connections:
            await socket.close(code=1013, reason="Too many connections")
            return

        self._open += 1
        visitor_id = uuid.uuid4().hex
        try:
            await self._telemetry.visitor_joined(visitor_id)
            await socket.send_text((await self._telemetry.snapshot()).model_dump_json())
            self._sockets[visitor_id] = socket
            # Visitors have nothing to say; reading is how a disconnect is noticed.
            while (await socket.receive())["type"] != "websocket.disconnect":
                pass
        except WebSocketDisconnect:
            pass
        finally:
            self._open -= 1
            self._sockets.pop(visitor_id, None)
            await self._telemetry.visitor_left(visitor_id)

    async def _watch_for_changes(self) -> None:
        while True:
            try:
                async for _ in self._store.subscribe(CHANGED_CHANNEL):
                    self._changed.set()
            except StoreError as error:
                logger.warning("Telemetry event bus lost (%s); retrying", error)
            await asyncio.sleep(RESUBSCRIBE_SECONDS)

    async def _broadcast_forever(self) -> None:
        while True:
            with suppress(TimeoutError):
                await asyncio.wait_for(self._changed.wait(), self._interval)
            changed = self._changed.is_set()
            self._changed.clear()
            if self._sockets:
                try:
                    await self._broadcast(refresh=changed)
                except Exception:
                    logger.exception("Telemetry broadcast failed")
            # A burst of requests becomes a single update.
            await asyncio.sleep(min(MIN_BROADCAST_GAP_SECONDS, self._interval))

    async def _broadcast(self, *, refresh: bool) -> None:
        telemetry = self._telemetry
        snapshot = await telemetry.snapshot() if refresh else telemetry.last_known()
        payload = snapshot.model_dump_json()
        await asyncio.gather(
            *(self._send(vid, socket, payload) for vid, socket in list(self._sockets.items()))
        )

    async def _send(self, visitor_id: str, socket: WebSocket, payload: str) -> None:
        try:
            await asyncio.wait_for(socket.send_text(payload), SEND_TIMEOUT_SECONDS)
        except Exception:
            # Gone or too slow. Closing ends serve(), which does the clean-up.
            self._sockets.pop(visitor_id, None)
            with suppress(Exception):
                await asyncio.wait_for(socket.close(code=1011), SEND_TIMEOUT_SECONDS)

    async def _renew_visitors_forever(self) -> None:
        while True:
            await asyncio.sleep(LEASE_SECONDS / 3)
            if self._sockets:
                await self._telemetry.renew_visitors(list(self._sockets))
                # Also picks up expired leases, and a store that has gone away or come back.
                self._changed.set()
