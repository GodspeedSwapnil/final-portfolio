"""One contract, run against every Store implementation."""

import asyncio

import fakeredis
import pytest

from app.store import MemoryStore, RedisStore, StoreError, connect_store


@pytest.fixture(params=["memory", "redis"])
async def store(request):
    if request.param == "memory":
        instance = MemoryStore()
    else:
        instance = RedisStore(fakeredis.FakeAsyncRedis(decode_responses=True))
    yield instance
    await instance.close()


async def test_get_returns_what_was_set(store):
    assert await store.get("key") is None
    await store.set("key", "value")
    assert await store.get("key") == "value"


async def test_values_expire(store):
    await store.set("key", "value", ttl=0.05)
    assert await store.get("key") == "value"
    await asyncio.sleep(0.1)
    assert await store.get("key") is None


async def test_increment_counts_from_zero(store):
    assert await store.increment("hits") == 1
    assert await store.increment("hits") == 2
    assert await store.get("hits") == "2"


async def test_leases_count_until_released_or_expired(store):
    await store.renew_leases("visitors", ["a", "b"], ttl=30)
    await store.renew_leases("visitors", ["b", "c"], ttl=30)
    assert await store.count_leases("visitors") == 3

    await store.release_lease("visitors", "a")
    assert await store.count_leases("visitors") == 2

    await store.renew_leases("visitors", ["b", "c"], ttl=0.05)
    await asyncio.sleep(0.1)
    assert await store.count_leases("visitors") == 0


async def test_every_subscriber_receives_published_messages(store):
    async def first_message():
        async for message in store.subscribe("events"):
            return message

    listeners = [asyncio.create_task(first_message()) for _ in range(2)]
    await asyncio.sleep(0.1)
    await store.publish("other", "ignored")
    await store.publish("events", "hello")

    assert await asyncio.wait_for(asyncio.gather(*listeners), 2) == ["hello", "hello"]


async def test_connect_store_uses_memory_without_a_url():
    store, degraded = await connect_store(None)
    assert isinstance(store, MemoryStore)
    assert degraded is False


async def test_connect_store_falls_back_when_redis_is_unreachable():
    store, degraded = await connect_store("redis://127.0.0.1:1/0")
    assert isinstance(store, MemoryStore)
    assert degraded is True


async def test_redis_failures_surface_as_store_errors():
    server = fakeredis.FakeServer()
    store = RedisStore(fakeredis.FakeAsyncRedis(server=server, decode_responses=True))
    server.connected = False

    with pytest.raises(StoreError):
        await store.increment("hits")
