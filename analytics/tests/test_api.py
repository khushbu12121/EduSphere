"""HTTP tests with HTTPX (through FastAPI's TestClient). Skipped if FastAPI is not installed."""
import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")
from fastapi.testclient import TestClient  # noqa: E402

from app.main import SERVICE_TOKEN, app  # noqa: E402

client = TestClient(app)
AUTH = {"x-service-token": SERVICE_TOKEN}


def test_health_is_public():
    assert client.get("/health").status_code == 200


def test_service_token_is_required():
    assert client.post("/v1/analytics/cohort", json={"learners": []}).status_code == 401


def test_cohort_success_and_validation():
    assert client.post("/v1/analytics/cohort", json={"learners": []}, headers=AUTH).status_code == 200
    assert client.post("/v1/analytics/cohort", json={"learners": "no"}, headers=AUTH).status_code == 422
