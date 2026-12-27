from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from ..telemetry import StoreStatus

router = APIRouter()


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    store: StoreStatus


@router.get("/api/health")
async def health(request: Request) -> Health:
    store = await request.app.state.telemetry.store_status()
    return Health(status="degraded" if store.degraded else "ok", store=store)
