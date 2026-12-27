from collections.abc import AsyncIterator, Iterable
from typing import Protocol


class StoreError(Exception):
    """The store could not be reached. Callers degrade; they do not fail the request."""


class Store(Protocol):
    """Cache, counters, leases and event bus shared by every backend instance.

    TTLs are in seconds. Every method may raise StoreError.
    """

    backend: str

    async def ping(self) -> None: ...

    async def get(self, key: str) -> str | None: ...

    async def set(self, key: str, value: str, ttl: float | None = None) -> None: ...

    async def increment(self, key: str) -> int: ...

    async def renew_leases(self, group: str, members: Iterable[str], ttl: float) -> None:
        """Add members to a group, or extend them. A member not renewed in time drops out."""
        ...

    async def release_lease(self, group: str, member: str) -> None: ...

    async def count_leases(self, group: str) -> int: ...

    async def publish(self, channel: str, message: str) -> None: ...

    def subscribe(self, channel: str) -> AsyncIterator[str]:
        """Yield messages published after iteration starts. Slow readers may miss some."""
        ...

    async def close(self) -> None: ...
