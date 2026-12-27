import asyncio
import time
from collections.abc import AsyncIterator, Iterable

SUBSCRIBER_QUEUE_SIZE = 100


class MemoryStore:
    """Single-process store. State is lost on restart and not shared between workers."""

    backend = "memory"

    def __init__(self) -> None:
        self._values: dict[str, tuple[str, float | None]] = {}
        self._leases: dict[str, dict[str, float]] = {}
        self._subscribers: dict[str, set[asyncio.Queue[str]]] = {}

    async def ping(self) -> None:
        return None

    async def get(self, key: str) -> str | None:
        value, expires_at = self._values.get(key, (None, None))
        if expires_at is not None and expires_at <= time.monotonic():
            del self._values[key]
            return None
        return value

    async def set(self, key: str, value: str, ttl: float | None = None) -> None:
        self._values[key] = (value, None if ttl is None else time.monotonic() + ttl)

    async def increment(self, key: str) -> int:
        count = int(await self.get(key) or 0) + 1
        expires_at = self._values[key][1] if key in self._values else None
        self._values[key] = (str(count), expires_at)
        return count

    async def renew_leases(self, group: str, members: Iterable[str], ttl: float) -> None:
        expires_at = time.monotonic() + ttl
        self._leases.setdefault(group, {}).update(dict.fromkeys(members, expires_at))

    async def release_lease(self, group: str, member: str) -> None:
        self._leases.get(group, {}).pop(member, None)

    async def count_leases(self, group: str) -> int:
        now = time.monotonic()
        live = {m: at for m, at in self._leases.get(group, {}).items() if at > now}
        self._leases[group] = live
        return len(live)

    async def publish(self, channel: str, message: str) -> None:
        for queue in self._subscribers.get(channel, ()):
            if not queue.full():
                queue.put_nowait(message)

    async def subscribe(self, channel: str) -> AsyncIterator[str]:
        queue: asyncio.Queue[str] = asyncio.Queue(SUBSCRIBER_QUEUE_SIZE)
        subscribers = self._subscribers.setdefault(channel, set())
        subscribers.add(queue)
        try:
            while True:
                yield await queue.get()
        finally:
            subscribers.discard(queue)

    async def close(self) -> None:
        return None
