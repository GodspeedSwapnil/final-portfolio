import fakeredis

from app.store import RedisStore
from app.telemetry import Telemetry


async def test_store_outage_keeps_last_known_values_and_recovers():
    server = fakeredis.FakeServer()
    telemetry = Telemetry(RedisStore(fakeredis.FakeAsyncRedis(server=server, decode_responses=True)))
    await telemetry.record_request("GET", "/api/resume", 200, 1.5)
    before = await telemetry.snapshot()

    server.connected = False
    await telemetry.record_request("GET", "/api/metrics", 200, 1.5)
    during = await telemetry.snapshot()
    server.connected = True
    after = await telemetry.snapshot()

    assert before.store.degraded is False
    assert during.store.degraded is True
    assert during.requests_total == 1
    assert during.last_route.path == "/api/resume"
    assert after.store.degraded is False
