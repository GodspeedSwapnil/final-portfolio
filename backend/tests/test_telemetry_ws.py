import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.config import Settings
from app.main import create_app


def receive_until(socket, condition, attempts=20):
    """Snapshots also arrive on a timer, so wait for the one that matters."""
    for _ in range(attempts):
        snapshot = socket.receive_json()
        if condition(snapshot):
            return snapshot
    raise AssertionError(f"condition never met; last snapshot: {snapshot}")


def test_first_snapshot_already_counts_this_visitor(client):
    with client.websocket_connect("/ws/telemetry") as socket:
        snapshot = socket.receive_json()

    assert snapshot["active_visitors"] == 1
    assert snapshot["requests_total"] == 0
    assert snapshot["last_route"] is None
    assert snapshot["store"] == {"backend": "memory", "degraded": False}


def test_stream_keeps_uptime_ticking():
    with TestClient(create_app(Settings(telemetry_interval=0.05))) as client:
        with client.websocket_connect("/ws/telemetry") as socket:
            first = socket.receive_json()
            later = receive_until(
                socket, lambda s: s["uptime_seconds"] > first["uptime_seconds"]
            )

    assert later["active_visitors"] == 1


def test_a_request_is_pushed_without_waiting_for_the_timer():
    # The timer cannot fire during this test, so only the event bus can deliver this.
    with TestClient(create_app(Settings(telemetry_interval=3600))) as client:
        with client.websocket_connect("/ws/telemetry") as socket:
            socket.receive_json()
            client.get("/api/resume")
            snapshot = receive_until(socket, lambda s: s["requests_total"] == 1)

    assert snapshot["last_route"]["path"] == "/api/resume"


def test_visitors_are_added_and_removed(client):
    with client.websocket_connect("/ws/telemetry") as first:
        first.receive_json()
        with client.websocket_connect("/ws/telemetry") as second:
            assert second.receive_json()["active_visitors"] == 2
        receive_until(first, lambda s: s["active_visitors"] == 1)


def test_connections_over_the_limit_are_refused():
    with TestClient(create_app(Settings(max_connections=1))) as client:
        with client.websocket_connect("/ws/telemetry") as first:
            first.receive_json()
            with client.websocket_connect("/ws/telemetry") as second:
                with pytest.raises(WebSocketDisconnect) as refused:
                    second.receive_json()

    assert refused.value.code == 1013


def test_idle_ticks_do_not_read_the_store():
    with TestClient(create_app(Settings(telemetry_interval=0.02))) as client:
        store = client.app.state.telemetry._store
        with client.websocket_connect("/ws/telemetry") as socket:
            for _ in range(5):
                socket.receive_json()
            reads = 0
            original = store.count_leases

            async def counting(group):
                nonlocal reads
                reads += 1
                return await original(group)

            store.count_leases = counting
            for _ in range(10):
                socket.receive_json()

    # Leaving the socket may trigger one more refresh.
    assert reads <= 1
