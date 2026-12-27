import json

from fastapi.testclient import TestClient

from app.config import RESUME_PATH, Settings
from app.main import create_app


def test_health_reports_ok_on_the_memory_store(client):
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "store": {"backend": "memory", "degraded": False}}


def test_health_is_degraded_when_configured_redis_is_unreachable():
    settings = Settings(redis_url="redis://127.0.0.1:1/0")

    with TestClient(create_app(settings)) as client:
        body = client.get("/api/health").json()
        assert client.get("/api/resume").status_code == 200

    assert body == {"status": "degraded", "store": {"backend": "memory", "degraded": True}}


def test_resume_serves_the_data_file_unchanged(client):
    response = client.get("/api/resume")

    assert response.status_code == 200
    assert response.json() == json.loads(RESUME_PATH.read_text(encoding="utf-8"))


def test_metrics_count_requests_and_name_the_last_route(client):
    client.get("/api/resume")
    client.get("/api/resume")

    body = client.get("/api/metrics").json()

    assert body["requests_total"] == 2
    assert body["active_visitors"] == 0
    assert body["uptime_seconds"] >= 0
    assert body["last_route"]["method"] == "GET"
    assert body["last_route"]["path"] == "/api/resume"
    assert body["last_route"]["status"] == 200
    assert body["last_route"]["duration_ms"] >= 0


def test_health_probes_are_not_counted(client):
    client.get("/api/health")

    body = client.get("/api/metrics").json()

    assert body["requests_total"] == 0
    assert body["last_route"] is None


def test_unknown_paths_and_methods_are_never_echoed_to_visitors(client):
    client.request("RUDEWORD", "/say/something-rude?x=1")

    response = client.get("/api/metrics")

    assert response.json()["last_route"]["path"] == "unmatched"
    assert response.json()["last_route"]["method"] == "OTHER"
    assert "rude" not in response.text.lower()


def test_cors_allows_only_configured_origins(client):
    allowed = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    denied = client.get("/api/health", headers={"Origin": "https://evil.example"})

    assert allowed.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "access-control-allow-origin" not in denied.headers
