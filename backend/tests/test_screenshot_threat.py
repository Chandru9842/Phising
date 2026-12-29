"""
Tests for Phase 6B: Screenshot OCR Concurrency, Queue Controller & Asynchronous Processing
"""

import io
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.api.payments import require_paid_user
from app.api.screenshot import _require_paid_user_or_admin
from app.core.ocr_queue import ocr_controller, JobStatus
from app.config import settings

client = TestClient(app)


@pytest.fixture
def paid_screenshot_auth():
    """Temporarily overrides paid screenshot auth dependencies for queue/validation tests."""
    prev_paid = app.dependency_overrides.get(require_paid_user)
    prev_paid_or_admin = app.dependency_overrides.get(_require_paid_user_or_admin)
    app.dependency_overrides[require_paid_user] = lambda: {"uid": "test-paid-uid"}
    app.dependency_overrides[_require_paid_user_or_admin] = lambda: {"uid": "test-paid-uid", "is_admin": False}
    try:
        yield
    finally:
        if prev_paid is None:
            app.dependency_overrides.pop(require_paid_user, None)
        else:
            app.dependency_overrides[require_paid_user] = prev_paid
        if prev_paid_or_admin is None:
            app.dependency_overrides.pop(_require_paid_user_or_admin, None)
        else:
            app.dependency_overrides[_require_paid_user_or_admin] = prev_paid_or_admin


def create_test_image_bytes(format="PNG", text="Sample"):
    img = Image.new("RGB", (200, 100), color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format=format)
    return buf.getvalue()


def test_screenshot_endpoints_require_auth():
    """Verify paid screenshot endpoints reject unauthenticated requests with 401."""
    assert client.get("/api/v1/screenshot/queue/status").status_code == 401
    assert client.get("/api/v1/screenshot/jobs/non-existent-uuid-1234").status_code == 401
    files = {"file": ("test.png", create_test_image_bytes(format="PNG"), "image/png")}
    assert client.post("/api/v1/screenshot/analyze/async", files=files).status_code == 401


def test_ocr_queue_status_endpoint(paid_screenshot_auth):
    """Verify queue telemetry endpoint returns expected metrics."""
    response = client.get("/api/v1/screenshot/queue/status")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "telemetry" in data
    telemetry = data["telemetry"]
    assert "max_concurrent" in telemetry
    assert "max_queue_depth" in telemetry
    assert "active_scans" in telemetry
    assert "queued_scans" in telemetry


def test_async_screenshot_job_submission(paid_screenshot_auth):
    """Verify submitting an image to /analyze/async returns 202 Accepted and valid job_id."""
    img_bytes = create_test_image_bytes(format="PNG")
    files = {"file": ("test_async.png", img_bytes, "image/png")}
    response = client.post("/api/v1/screenshot/analyze/async", files=files)
    assert response.status_code == 202
    data = response.json()
    assert "job_id" in data
    assert data["status"] in ["queued", "processing", "completed"]
    assert "poll_url" in data
    job_id = data["job_id"]

    # Verify job can be queried by its owner via /jobs/{job_id}.
    # Server-side EasyOCR is intentionally disabled (client-side Tesseract.js is used),
    # so the background task may transition to 'failed' immediately under TestClient.
    job_resp = client.get(f"/api/v1/screenshot/jobs/{job_id}")
    assert job_resp.status_code == 200
    job_data = job_resp.json()
    assert job_data["job_id"] == job_id
    assert job_data["status"] in ["queued", "processing", "completed", "failed"]


def test_job_not_found_returns_404(paid_screenshot_auth):
    """Verify querying an invalid job ID returns 404 Not Found."""
    response = client.get("/api/v1/screenshot/jobs/non-existent-uuid-1234")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_async_disallowed_extension_rejected(paid_screenshot_auth):
    """Verify /analyze/async rejects disallowed file extensions."""
    files = {"file": ("malware.exe", b"fake binary data", "application/octet-stream")}
    response = client.post("/api/v1/screenshot/analyze/async", files=files)
    assert response.status_code == 400


def test_async_corrupted_magic_bytes_rejected(paid_screenshot_auth):
    """Verify /analyze/async validates magic bytes before accepting."""
    files = {"file": ("fake.png", b"not a png magic byte stream", "image/png")}
    response = client.post("/api/v1/screenshot/analyze/async", files=files)
    assert response.status_code == 400


def test_ocr_controller_stats():
    """Verify OCR controller internal statistics report correctly."""
    stats = ocr_controller.get_stats()
    assert stats["max_concurrent"] == settings.MAX_CONCURRENT_OCR
    assert stats["max_queue_depth"] == settings.MAX_OCR_QUEUE_DEPTH
    assert isinstance(stats["active_scans"], int)
    assert isinstance(stats["queued_scans"], int)
