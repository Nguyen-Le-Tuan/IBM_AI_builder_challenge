"""Tests for PostRef optional fields — Issue #23 [A1] T20.

All posts, URLs, and quotes in this file are MOCK (fictional data).
Paths are resolved relative to this file so the tests work regardless of
the working directory.
"""

import copy
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.schemas import Annotation, PostRef

# Resolve the frozen MOCK contract example relative to this test file
_CONTRACTS_DIR = Path(__file__).resolve().parent.parent.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"


# ---------------------------------------------------------------------------
# Criterion 1: post with neither post_id nor created_at validates
# ---------------------------------------------------------------------------

def test_postref_no_optional_fields():
    """PostRef.model_validate({"platform": "web"}) succeeds; both optional
    fields are None; exclude_none dump returns exactly {"platform": "web"}."""
    pr = PostRef.model_validate({"platform": "web"})
    assert pr.post_id is None
    assert pr.created_at is None
    assert pr.model_dump(exclude_none=True) == {"platform": "web"}


# ---------------------------------------------------------------------------
# Criterion 2: post with only post_id, or only created_at, validates
# ---------------------------------------------------------------------------

def test_postref_only_post_id():
    """{"platform": "web", "post_id": "p7"} validates and dumps to same dict."""
    data = {"platform": "web", "post_id": "p7"}
    pr = PostRef.model_validate(data)
    assert pr.model_dump(exclude_none=True) == data


def test_postref_only_created_at():
    """{"platform": "fixture", "created_at": "2026-11-10T14:02:00Z"} validates
    and dumps to same dict."""
    data = {"platform": "fixture", "created_at": "2026-11-10T14:02:00Z"}
    pr = PostRef.model_validate(data)
    assert pr.model_dump(exclude_none=True) == data


# ---------------------------------------------------------------------------
# Criterion 3: platform is still required
# ---------------------------------------------------------------------------

def test_postref_missing_platform_raises():
    """PostRef.model_validate({}) raises ValidationError."""
    with pytest.raises(ValidationError):
        PostRef.model_validate({})


def test_postref_no_platform_with_other_fields_raises():
    """PostRef.model_validate({"post_id": "p7", "created_at": "2026-11-10T14:02:00Z"})
    raises ValidationError."""
    with pytest.raises(ValidationError):
        PostRef.model_validate({"post_id": "p7", "created_at": "2026-11-10T14:02:00Z"})


# ---------------------------------------------------------------------------
# Criterion 4: unknown fields are still rejected
# ---------------------------------------------------------------------------

def test_postref_forbids_extra_field():
    """PostRef.model_validate({"platform": "web", "author": "x"}) raises
    ValidationError."""
    with pytest.raises(ValidationError):
        PostRef.model_validate({"platform": "web", "author": "x"})


# ---------------------------------------------------------------------------
# Criterion 5: whole Annotation with post that has neither optional field
# ---------------------------------------------------------------------------

def test_annotation_post_without_optional_fields():
    """Load MOCK contract example, replace post with {"platform": "web"},
    validate Annotation, and check that the dump equals the modified dict."""
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    modified = copy.deepcopy(raw)
    modified["post"] = {"platform": "web"}
    annotation = Annotation.model_validate(modified)
    dumped = annotation.model_dump(by_alias=True, exclude_none=True)
    assert dumped == modified
    assert "post_id" not in dumped["post"]
    assert "created_at" not in dumped["post"]


# ---------------------------------------------------------------------------
# Criterion 6: unchanged MOCK contract example still round-trips
# ---------------------------------------------------------------------------

def test_annotation_example_round_trips():
    """The unmodified MOCK contract example round-trips through Annotation with
    all three post fields present."""
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    annotation = Annotation.model_validate(raw)
    dumped = annotation.model_dump(by_alias=True, exclude_none=True)
    assert dumped == raw


# ---------------------------------------------------------------------------
# Criterion 7: GET /checks/<job id> returns 200 equal to the MOCK example
# ---------------------------------------------------------------------------

def test_get_check_still_returns_mock_example():
    """POST then GET answers 200 with body equal to the MOCK example JSON
    (with check_id replaced by the job's id)."""
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.store import JobStore

    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    store = JobStore()
    client = TestClient(create_app(store))
    post_resp = client.post("/checks", json={"post_text": "MOCK text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]
    resp = client.get(f"/checks/{check_id}")
    assert resp.status_code == 200
    expected = dict(raw)
    expected["check_id"] = check_id
    assert resp.json() == expected
