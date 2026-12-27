from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import RESUME_PATH, Settings
from .resume import load_resume
from .routes import health, resume, telemetry
from .store import StoreError, connect_store
from .telemetry import Telemetry, TelemetryHub, TelemetryMiddleware


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        store, is_fallback = await connect_store(settings.redis_url)
        app.state.telemetry = Telemetry(store, is_fallback=is_fallback)
        app.state.hub = TelemetryHub(
            app.state.telemetry,
            store,
            interval=settings.telemetry_interval,
            max_connections=settings.max_connections,
        )
        app.state.hub.start()
        yield
        await app.state.hub.stop()
        with suppress(StoreError):
            await store.close()

    app = FastAPI(title="Swapnil Mukherjee: System-First Portfolio", lifespan=lifespan)
    app.state.resume = load_resume(RESUME_PATH)

    app.add_middleware(TelemetryMiddleware)
    # Added last so it is outermost: preflight requests are answered here and never counted.
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET"]
    )

    app.include_router(health.router)
    app.include_router(resume.router)
    app.include_router(telemetry.router)
    return app


app = create_app()
