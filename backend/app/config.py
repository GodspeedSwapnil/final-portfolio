import os
from dataclasses import dataclass
from pathlib import Path

RESUME_PATH = Path(__file__).resolve().parent.parent / "data" / "resume.json"

DEFAULT_CORS_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")


@dataclass(frozen=True)
class Settings:
    redis_url: str | None = None
    cors_origins: tuple[str, ...] = DEFAULT_CORS_ORIGINS
    telemetry_interval: float = 1.0
    max_connections: int = 200

    @classmethod
    def from_env(cls) -> "Settings":
        origins = tuple(
            origin.strip().rstrip("/")
            for origin in os.environ.get("CORS_ORIGINS", "").split(",")
            if origin.strip()
        )
        return cls(
            redis_url=os.environ.get("REDIS_URL", "").strip() or None,
            cors_origins=origins or DEFAULT_CORS_ORIGINS,
        )
