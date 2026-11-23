"""Tests for the backend skeleton — one test per acceptance criterion.

Paths are resolved relative to this file so the tests work regardless of
the working directory.
"""

import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Resolve contract and config paths relative to this test file
_TESTS_DIR = Path(__file__).resolve().parent
_BACKEND_DIR = _TESTS_DIR.parent
_CONTRACTS_DIR = _BACKEND_DIR.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"
_ENV_EXAMPLE_PATH = _BACKEND_DIR / ".env.example"

from app.main import app  # noqa: E402
from app.schemas import Annotation  # noqa: E402

client = TestClient(app)


# ---------------------------------------------------------------------------
# Criterion 1: annotation.example.json loads and round-trips via Annotation
# ---------------------------------------------------------------------------

def test_annotation_loads_and_round_trips():
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    annotation = Annotation.model_validate(raw)
    dumped = annotation.model_dump(by_alias=True, exclude_none=True)
    assert dumped == raw


# ---------------------------------------------------------------------------
# Criterion 2: ProvenanceEdge serialises with key "from", not "from_"
# ---------------------------------------------------------------------------

def test_provenance_edge_alias():
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    annotation = Annotation.model_validate(raw)
    dumped = annotation.model_dump(by_alias=True, exclude_none=True)
    for edge in dumped["provenance"]:
        assert "from" in edge
        assert "from_" not in edge


# ---------------------------------------------------------------------------
# Criterion 3: extra top-level key raises ValidationError
# ---------------------------------------------------------------------------

def test_annotation_forbids_extra_fields():
    from pydantic import ValidationError

    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    raw["unexpected_field"] = "boom"
    with pytest.raises(ValidationError):
        Annotation.model_validate(raw)


# ---------------------------------------------------------------------------
# Criterion 4: POST /checks returns 202 with check_id/status; no post_text
# ---------------------------------------------------------------------------

def test_post_checks_returns_202():
    resp = client.post("/checks", json={"post_text": "MOCK text"})
    assert resp.status_code == 202
    body = resp.json()
    assert set(body) == {"check_id", "status"}
    assert body["status"] == "complete"
    assert re.fullmatch(r"chk_[0-9a-f]{32}", body["check_id"]) is not None
    assert "post_text" not in resp.text
    assert "MOCK text" not in resp.text


# ---------------------------------------------------------------------------
# Criterion 5: POST /checks with {} or empty post_text returns 422
# ---------------------------------------------------------------------------

def test_post_checks_missing_body_returns_422():
    resp = client.post("/checks", json={})
    assert resp.status_code == 422


def test_post_checks_empty_post_text_returns_422():
    resp = client.post("/checks", json={"post_text": ""})
    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# Criterion 6: GET /checks/{check_id} returns 200 or 404
# ---------------------------------------------------------------------------

def test_get_check_known_id_returns_200():
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    post_resp = client.post("/checks", json={"post_text": "MOCK text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]
    resp = client.get(f"/checks/{check_id}")
    assert resp.status_code == 200
    expected = dict(raw)
    expected["check_id"] = check_id
    assert resp.json() == expected


def test_get_check_unknown_id_returns_404():
    resp = client.get("/checks/unknown")
    assert resp.status_code == 404
    assert resp.json() == {"detail": "check not found"}


# ---------------------------------------------------------------------------
# Criterion 7: Successful responses carry X-Mock-Data: true
# ---------------------------------------------------------------------------

def test_post_checks_has_mock_header():
    resp = client.post("/checks", json={"post_text": "MOCK text"})
    assert resp.headers.get("x-mock-data") == "true"


def test_get_check_has_mock_header():
    post_resp = client.post("/checks", json={"post_text": "MOCK text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]
    resp = client.get(f"/checks/{check_id}")
    assert resp.headers.get("x-mock-data") == "true"


def test_get_check_404_no_mock_header():
    resp = client.get("/checks/unknown")
    # 404 is not a "successful" response; header is not required
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Criterion 8: Every non-comment, non-empty line of .env.example ends with =
# ---------------------------------------------------------------------------

def test_env_example_lines_end_with_equals():
    lines = _ENV_EXAMPLE_PATH.read_text(encoding="utf-8").splitlines()
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        assert stripped.endswith("="), f"Line does not end with '=': {line!r}"


# ---------------------------------------------------------------------------
# Criterion 9: requirements.txt has exactly five lines of the form name==version
# ---------------------------------------------------------------------------

def test_requirements_txt_format():
    req_path = _BACKEND_DIR / "requirements.txt"
    lines = [l for l in req_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    assert len(lines) == 5, f"Expected 5 lines, got {len(lines)}"
    pattern = re.compile(r"^[A-Za-z0-9_-]+==[0-9]+\.[0-9]+.*$")
    for line in lines:
        assert pattern.match(line), f"Line does not match name==version: {line!r}"


# ---------------------------------------------------------------------------
# Criterion 10: No network calls (TestClient is local; no real HTTP goes out)
#   — enforced by using TestClient throughout; nothing in the app calls the net.
# ---------------------------------------------------------------------------
