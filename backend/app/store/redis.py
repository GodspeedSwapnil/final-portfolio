import time
from collections.abc import AsyncIterator, Iterable, Iterator
from contextlib import contextmanager

from redis.asyncio import Redis
from redis.exceptions import RedisError

from .base import StoreError

KEY_PREFIX = "portfolio:"
TIMEOUT_SECONDS = 3


@contextmanager
def _translate_errors() -> Iterator[None]:
    try:
        yield
    except (RedisError, OSError) as error:
        raise StoreError(str(error)) from error


class RedisStore:
    """Store shared between instances. Works with any Redis, including Upstash (rediss://)."""

    backend = "redis"

    def __init__(self, client: Redis) -> None:
        self._redis = client

    @classmethod
    def from_url(cls, url: str) -> "RedisStore":
        return cls(
            Redis.from_url(
                url,
                decode_responses=True,
                socket_connect_timeout=TIMEOUT_SECONDS,
                socket_timeout=TIMEOUT_SECONDS,
            )
        )

    async def ping(self) -> None:
        with _translate_errors():
            await self._redis.ping()

    async def get(self, key: str) -> str | None:
        with _translate_errors():
            return await self._redis.get(KEY_PREFIX + key)

    async def set(self, key: str, value: str, ttl: float | None = None) -> None:
        with _translate_errors():
            await self._redis.set(
                KEY_PREFIX + key, value, px=None if ttl is None else int(ttl * 1000)
            )

    async def increment(self, key: str) -> int:
        with _translate_errors():
            return await self._redis.incr(KEY_PREFIX + key)

    async def renew_leases(self, group: str, members: Iterable[str], ttl: float) -> None:
        expires_at = time.time() + ttl
        scores = dict.fromkeys(members, expires_at)
        if scores:
            with _translate_errors():
                await self._redis.zadd(KEY_PREFIX + group, scores)

    async def release_lease(self, group: str, member: str) -> None:
        with _translate_errors():
            await self._redis.zrem(KEY_PREFIX + group, member)

    async def count_leases(self, group: str) -> int:
        with _translate_errors():
            async with self._redis.pipeline() as pipe:
                pipe.zremrangebyscore(KEY_PREFIX + group, "-inf", time.time())
                pipe.zcard(KEY_PREFIX + group)
                return (await pipe.execute())[1]

    async def publish(self, channel: str, message: str) -> None:
        with _translate_errors():
            await self._redis.publish(KEY_PREFIX + channel, message)

    async def subscribe(self, channel: str) -> AsyncIterator[str]:
        with _translate_errors():
            async with self._redis.pubsub() as pubsub:
                await pubsub.subscribe(KEY_PREFIX + channel)
                while True:
                    # Polling with a timeout, because listen() would raise on an idle socket.
                    message = await pubsub.get_message(
                        ignore_subscribe_messages=True, timeout=TIMEOUT_SECONDS - 1
                    )
                    if message is not None:
                        yield message["data"]

    async def close(self) -> None:
        with _translate_errors():
            await self._redis.aclose()
