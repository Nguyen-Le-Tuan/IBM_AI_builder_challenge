"""Tests for Issue #137: a failed check logs one line with the error's class name
and, for a provider error, the HTTP status.

All post texts, URLs, check IDs, messages and data in this file are MOCK (fictional data).
Paths are resolved relative to this file so the tests work regardless of the
working directory.

MOCK
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Optional
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.groq_provider import GroqProvider, GROQ_TIMEOUT_SECONDS
from app.main import create_app
from app.provider import ProviderError
from app.results import ResultStore
from app.schemas import Annotation
from app.store import JobStore

# ---------------------------------------------------------------------------
# Shared MOCK test data
# ---------------------------------------------------------------------------

POST_TEXT = "MOCK-MARKER-POST-7f1a coffee prevents everything"
URL = "https://news.example/mock"

_CONTRACTS_DIR = Path(__file__).resolve().parent.parent.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"


def _load_mock_annotation(check_id: str = "chk_00000000000000000000000000000000") -> Annotation:
    """Load the MOCK example from the frozen contract file."""
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    raw["check_id"] = check_id
    return Annotation.model_validate(raw)


def _make_client(checker):
    """Build a TestClient with the given checker. All values are MOCK."""
    store = JobStore()
    results = ResultStore()
    app = create_app(store, results, checker=checker)
    return TestClient(app), store


def _post(client) -> dict:
    """POST /checks with MOCK data and return the JSON body."""
    resp = client.post(
        "/checks",
        json={"post_text": POST_TEXT, "source_url": URL},
    )
    return resp


# ---------------------------------------------------------------------------
# Criterion: A provider error with a status
# ---------------------------------------------------------------------------


def test_provider_error_with_status(caplog):
    """ProviderError with status_code=503 → 502, one WARNING log line."""
    def checker(check_id, post_text, source_url):
        raise ProviderError("MOCK message", status_code=503)

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = _post(client)

    assert resp.status_code == 502
    assert resp.json() == {"detail": "check failed"}
    assert len(caplog.records) == 1
    record = caplog.records[0]
    assert record.levelno == logging.WARNING
    assert record.message == "check failed: ProviderError status=503"


# ---------------------------------------------------------------------------
# Criterion: A provider error without a status
# ---------------------------------------------------------------------------


def test_provider_error_without_status(caplog):
    """ProviderError with no status_code → 502, message has no status=."""
    def checker(check_id, post_text, source_url):
        raise ProviderError("MOCK message")

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = _post(client)

    assert resp.status_code == 502
    assert len(caplog.records) == 1
    assert caplog.records[0].message == "check failed: ProviderError"


def test_provider_error_status_code_true(caplog):
    """status_code=True is not an int (bool), so it must not appear as status=."""
    def checker(check_id, post_text, source_url):
        raise ProviderError("MOCK message", status_code=True)

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = _post(client)

    assert resp.status_code == 502
    assert len(caplog.records) == 1
    assert caplog.records[0].message == "check failed: ProviderError"


def test_provider_error_status_code_string(caplog):
    """status_code='503' (a string) must not appear as status=."""
    def checker(check_id, post_text, source_url):
        # Pass a string to verify the int+not-bool guard
        err = ProviderError("MOCK message")
        err.status_code = "503"  # type: ignore[assignment]
        raise err

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = _post(client)

    assert resp.status_code == 502
    assert len(caplog.records) == 1
    assert caplog.records[0].message == "check failed: ProviderError"


# ---------------------------------------------------------------------------
# Criterion: Any other error
# ---------------------------------------------------------------------------


def test_runtime_error(caplog):
    """RuntimeError → 500, message is 'check failed: RuntimeError'."""
    def checker(check_id, post_text, source_url):
        raise RuntimeError("MOCK secret text")

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = _post(client)

    assert resp.status_code == 500
    assert resp.json() == {"detail": "check failed"}
    assert len(caplog.records) == 1
    assert caplog.records[0].message == "check failed: RuntimeError"


def test_value_error_with_post_text(caplog):
    """ValueError whose message holds POST_TEXT → one record, no POST_TEXT in message."""
    def checker(check_id, post_text, source_url):
        raise ValueError(post_text)

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = _post(client)

    assert resp.status_code == 500
    assert len(caplog.records) == 1
    assert caplog.records[0].message == "check failed: ValueError"


# ---------------------------------------------------------------------------
# Criterion: Nothing else is in the line — parametrized over all six failure cases
# ---------------------------------------------------------------------------

# Each entry: (checker_factory_key, expected_message)
# checker_factory_key is used to build the checker inside the parametrize list.
# We build each as a lambda-style tuple to keep the parametrize list readable.

def _checker_provider_503(check_id, post_text, source_url):
    raise ProviderError("MOCK message", status_code=503)


def _checker_provider_no_status(check_id, post_text, source_url):
    raise ProviderError("MOCK message")


def _checker_provider_status_true(check_id, post_text, source_url):
    raise ProviderError("MOCK message", status_code=True)


def _checker_provider_status_string(check_id, post_text, source_url):
    err = ProviderError("MOCK message")
    err.status_code = "503"  # type: ignore[assignment]
    raise err


def _checker_runtime_error(check_id, post_text, source_url):
    raise RuntimeError("MOCK secret text")


def _checker_value_error_post_text(check_id, post_text, source_url):
    raise ValueError(post_text)


_FORBIDDEN_CONTENT_CASES = [
    pytest.param(_checker_provider_503, id="provider_503"),
    pytest.param(_checker_provider_no_status, id="provider_no_status"),
    pytest.param(_checker_provider_status_true, id="provider_status_true"),
    pytest.param(_checker_provider_status_string, id="provider_status_string"),
    pytest.param(_checker_runtime_error, id="runtime_error"),
    pytest.param(_checker_value_error_post_text, id="value_error_post_text"),
]


@pytest.mark.parametrize("checker_fn", _FORBIDDEN_CONTENT_CASES)
def test_log_line_has_no_forbidden_content(checker_fn, caplog):
    """In each failure case the record has no forbidden content, exc_info or stack_info."""
    client, _ = _make_client(checker_fn)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        _post(client)

    assert len(caplog.records) == 1
    record = caplog.records[0]
    # exc_info and stack_info must be absent
    assert record.exc_info is None
    assert record.stack_info is None
    # The message itself must not contain forbidden strings
    assert "MOCK message" not in record.message
    assert "MOCK secret text" not in record.message
    assert POST_TEXT not in record.message
    assert URL not in record.message
    # caplog.text must not contain any forbidden string
    assert "MOCK message" not in caplog.text
    assert "MOCK secret text" not in caplog.text
    assert POST_TEXT not in caplog.text
    assert URL not in caplog.text


# ---------------------------------------------------------------------------
# Criterion: Nothing else is in the line — check_id not in record
# ---------------------------------------------------------------------------


def test_log_line_no_check_id(caplog):
    """The log record's message must not contain the check id of the job."""
    captured_check_ids: list[str] = []

    def checker(check_id, post_text, source_url):
        captured_check_ids.append(check_id)
        raise ProviderError("MOCK message", status_code=503)

    store = JobStore()
    results = ResultStore()
    app = create_app(store, results, checker=checker)
    client = TestClient(app)

    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        client.post("/checks", json={"post_text": POST_TEXT, "source_url": URL})

    assert len(captured_check_ids) == 1
    real_check_id = captured_check_ids[0]
    record = caplog.records[0]
    assert real_check_id not in record.message
    assert real_check_id not in caplog.text


# ---------------------------------------------------------------------------
# Criterion: No failure, no line
# ---------------------------------------------------------------------------


def test_success_no_log(caplog):
    """A successful check leaves no log record for app.checks."""
    def checker(check_id, post_text, source_url):
        return _load_mock_annotation(check_id)

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = _post(client)

    assert resp.status_code == 202
    assert len(caplog.records) == 0


def test_invalid_source_url_no_log(caplog):
    """A request with ftp:// source_url (422) leaves no log record."""
    def checker(check_id, post_text, source_url):
        return _load_mock_annotation(check_id)

    client, _ = _make_client(checker)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = client.post(
            "/checks",
            json={"post_text": POST_TEXT, "source_url": "ftp://mock.example/x"},
        )

    assert resp.status_code == 422
    assert len(caplog.records) == 0


def test_default_app_no_log(caplog):
    """create_app() with no checker leaves no log record for app.checks."""
    app = create_app()
    client = TestClient(app)
    with caplog.at_level(logging.DEBUG, logger="app.checks"):
        resp = client.post("/checks", json={"post_text": POST_TEXT, "source_url": URL})

    assert resp.status_code == 202
    assert len(caplog.records) == 0


# ---------------------------------------------------------------------------
# Criterion: The Groq adapter carries the status
# ---------------------------------------------------------------------------


def _make_groq(handler):
    """Build a GroqProvider with MockTransport. All values are MOCK."""
    return GroqProvider(
        api_key="MOCK-KEY-not-real",
        model="mock-model",
        transport=httpx.MockTransport(handler),
        timeout=GROQ_TIMEOUT_SECONDS,
    )


from app.provider import ProviderRequest

_REQUEST = ProviderRequest(task="mock", system="MOCK system", user="MOCK user")


@pytest.mark.parametrize("bad_status", [503, 500, 400])
def test_groq_error_status_carries_status_code(bad_status):
    """GroqProvider.complete raises ProviderError with status_code == bad_status."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(bad_status, json={"error": "MOCK error"})

    p = _make_groq(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(_REQUEST)

    err = exc_info.value
    assert str(err) == "provider answered with an error status"
    assert err.status_code == bad_status
    assert err.__cause__ is None
    assert err.__context__ is None


def test_groq_connect_error_status_code_none():
    """ConnectError → ProviderError with status_code None."""
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("MOCK connect error")

    p = _make_groq(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(_REQUEST)

    assert exc_info.value.status_code is None


def test_groq_unreadable_body_status_code_none():
    """200 with unreadable body → ProviderError with status_code None."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={})

    p = _make_groq(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(_REQUEST)

    assert exc_info.value.status_code is None


# ---------------------------------------------------------------------------
# Criterion: ProviderError as before
# ---------------------------------------------------------------------------


def test_provider_error_default_status_code_none():
    err = ProviderError("x")
    assert err.status_code is None
    assert str(err) == "x"


def test_provider_error_with_status_code_str():
    err = ProviderError("x", status_code=503)
    assert str(err) == "x"
    assert err.status_code == 503


# ---------------------------------------------------------------------------
# Criterion: The source checks — "still fails" cases
# ---------------------------------------------------------------------------


def test_source_check_still_fails_main_has_print(monkeypatch):
    """test_no_print_or_logging_in_source_files fails when main.py holds 'print('."""
    from tests import test_checks  # noqa: PLC0415

    # Craft text: main.py has print(, source_url.py is clean
    _main_text = "import logging\nprint('oops')\n"
    _source_url_text = "# source_url module\n"

    def mock_read_text(self, encoding="utf-8"):
        name = self.name
        if name == "main.py":
            return _main_text
        if name == "source_url.py":
            return _source_url_text
        return ""

    with patch.object(Path, "read_text", mock_read_text):
        with pytest.raises(AssertionError):
            test_checks.test_no_print_or_logging_in_source_files()


def test_source_check_still_fails_source_url_has_print(monkeypatch):
    """test_no_print_or_logging_in_source_files fails when source_url.py holds 'print('."""
    from tests import test_checks  # noqa: PLC0415

    _main_text = "import logging\n"
    _source_url_text = "print('oops')\n"

    def mock_read_text(self, encoding="utf-8"):
        name = self.name
        if name == "main.py":
            return _main_text
        if name == "source_url.py":
            return _source_url_text
        return ""

    with patch.object(Path, "read_text", mock_read_text):
        with pytest.raises(AssertionError):
            test_checks.test_no_print_or_logging_in_source_files()


def test_source_check_still_fails_source_url_has_logging(monkeypatch):
    """test_no_print_or_logging_in_source_files fails when source_url.py holds 'logging'."""
    from tests import test_checks  # noqa: PLC0415

    _main_text = "import logging\n"
    _source_url_text = "import logging\n"

    def mock_read_text(self, encoding="utf-8"):
        name = self.name
        if name == "main.py":
            return _main_text
        if name == "source_url.py":
            return _source_url_text
        return ""

    with patch.object(Path, "read_text", mock_read_text):
        with pytest.raises(AssertionError):
            test_checks.test_no_print_or_logging_in_source_files()


def test_source_check_passes_with_import_logging_in_main(monkeypatch):
    """test_no_print_or_logging_in_source_files passes when main.py holds 'import logging'."""
    from tests import test_checks  # noqa: PLC0415

    _main_text = "import logging\nlogger = logging.getLogger('app.checks')\n"
    _source_url_text = "# source_url module\n"

    def mock_read_text(self, encoding="utf-8"):
        name = self.name
        if name == "main.py":
            return _main_text
        if name == "source_url.py":
            return _source_url_text
        return ""

    with patch.object(Path, "read_text", mock_read_text):
        # Must not raise
        test_checks.test_no_print_or_logging_in_source_files()
