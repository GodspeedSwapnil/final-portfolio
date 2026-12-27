import logging
from contextlib import suppress

from .base import Store, StoreError
from .memory import MemoryStore
from .redis import RedisStore

__all__ = ["MemoryStore", "RedisStore", "Store", "StoreError", "connect_store"]

logger = logging.getLogger("uvicorn.error")


async def connect_store(redis_url: str | None) -> tuple[Store, bool]:
    """Return the store to use, and whether it is a fallback for an unreachable Redis."""
    if redis_url is None:
        logger.info("REDIS_URL is not set; using the in-memory store")
        return MemoryStore(), False

    store = RedisStore.from_url(redis_url)
    try:
        await store.ping()
    except StoreError as error:
        logger.warning("Redis is unreachable (%s); using the in-memory store", error)
        with suppress(StoreError):
            await store.close()
        return MemoryStore(), True
    logger.info("Connected to Redis")
    return store, False
