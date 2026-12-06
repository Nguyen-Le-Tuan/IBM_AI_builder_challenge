"""Night branch 2026-12-01. Written by Claude (Anthropic), not by IBM Bob. All data is MOCK.

A check that runs in a thread: POST answers at once, GET reports the stage, then the result.
"""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import background_checks, create_app
from app.provider import ProviderError
from app.schemas import Annotation

EXAMPLE = Annotation.model_validate(
    json.loads((Path(__file__).resolve().parents[2] / "contracts" / "annotation.example.json").read_text(encoding="utf-8"))
)
BODY = {"post_text": "MOCK post text", "source_url": "https://news.example/story"}


def _wait_for(client: TestClient, check_id: str, done) -> dict:
    for _ in range(200):
        r = client.get(f"/checks/{check_id}")
        if done(r):
            return {"status_code": r.status_code, "body": r.json()}
        time.sleep(0.01)
    raise AssertionError("the check did not reach the expected state")


def test_setting_must_be_exactly_one():
    assert background_checks({"CHECKS_IN_BACKGROUND": "1"}) is True
    assert background_checks({"CHECKS_IN_BACKGROUND": "true"}) is False
    assert background_checks({}) is False


def test_post_answers_at_once_and_get_reports_the_stage():
    gate = threading.Event()
    reached = threading.Event()

    def checker(check_id, post_text, source_url, on_stage=None):
        on_stage("comparing")
        reached.set()
        gate.wait(5)
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker, background=True))
    r = client.post("/checks", json=BODY)
    assert r.status_code == 202
    assert r.json()["status"] == "running"
    check_id = r.json()["check_id"]
    assert reached.wait(5)
    running = client.get(f"/checks/{check_id}")
    assert running.status_code == 200
    assert running.json() == {"check_id": check_id, "status": "running", "stage": "comparing"}
    assert "MOCK post text" not in running.text
    gate.set()
    final = _wait_for(client, check_id, lambda r: r.json().get("status") == "complete")
    assert final["body"]["check_id"] == check_id
    assert final["body"]["claims"]


def test_a_failed_background_check_answers_502_and_logs_no_text(caplog):
    def checker(check_id, post_text, source_url, on_stage=None):
        raise ProviderError("provider answered with an error status", status_code=429)

    client = TestClient(create_app(checker=checker, background=True))
    with caplog.at_level("WARNING", logger="app.checks"):
        check_id = client.post("/checks", json=BODY).json()["check_id"]
        failed = _wait_for(client, check_id, lambda r: r.status_code == 502)
    assert failed["body"] == {"detail": "check failed"}
    assert "check failed: ProviderError status=429" in caplog.text
    assert "MOCK post text" not in caplog.text


def test_without_the_setting_a_check_still_runs_in_the_request():
    def checker(check_id, post_text, source_url):
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker))
    r = client.post("/checks", json=BODY)
    assert r.status_code == 202 and r.json()["status"] == "complete"


def test_a_background_check_whose_result_cannot_be_stored_ends_as_failed():
    """MOCK: storing the result raises. The check must not stay 'running' (the reader would wait
    four minutes); it ends as failed. Added after an independent review of the night branch."""
    from app.results import ResultStore

    class BrokenStore(ResultStore):
        def put(self, check_id, annotation):
            raise RuntimeError("MOCK: store is broken")

    def checker(check_id, post_text, source_url, on_stage=None):
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker, background=True, results=BrokenStore()))
    r = client.post("/checks", json=BODY)
    final = _wait_for(client, r.json()["check_id"], lambda r: r.status_code != 200 or r.json().get("status") != "running")
    assert final["status_code"] == 502
    assert "MOCK post text" not in json.dumps(final["body"])
