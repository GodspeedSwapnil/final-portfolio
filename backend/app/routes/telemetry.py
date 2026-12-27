from fastapi import APIRouter, Request, WebSocket

from ..telemetry import Snapshot

router = APIRouter()


@router.get("/api/metrics")
async def metrics(request: Request) -> Snapshot:
    return await request.app.state.telemetry.snapshot()


@router.websocket("/ws/telemetry")
async def telemetry(socket: WebSocket) -> None:
    await socket.app.state.hub.serve(socket)
