"""Tests for backend/app/openalex.py — one test per acceptance criterion.

All data in this file is MOCK. The DOI uses the test prefix 10.5555.
"""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from app import openalex
from app.fetch import USER_AGENT
from app.openalex import MAX_JSON_BYTES, OPENALEX_API, http_json_get, openalex_headers

REAL_CLIENT = httpx.Client  # the real class, kept before any test replaces it
MOCK_URL = OPENALEX_API + "/works/doi:10.5555/mock.0001"


def _use_mock(monkeypatch, handler):
    """Make every httpx.Client that http_json_get builds use MockTransport(handler). Returns the requests seen."""
    seen = []

    def record(request):
        seen.append(request)
        return handler(request)

    monkeypatch.setattr(openalex.httpx, "Client", lambda **kw: REAL_CLIENT(transport=httpx.MockTransport(record), **kw))
    return seen


# ---------------------------------------------------------------------------
# Criterion: The headers
# ---------------------------------------------------------------------------


def test_headers_no_api_key_none():
    assert openalex_headers(None) == {"User-Agent": USER_AGENT}


def test_headers_no_api_key_empty():
    assert openalex_headers("") == {"User-Agent": USER_AGENT}


def test_headers_with_api_key():
    result = openalex_headers("MOCK-openalex-key")
    assert result == {"User-Agent": USER_AGENT, "Authorization": "Bearer MOCK-openalex-key"}


# ---------------------------------------------------------------------------
# Criterion: Only OpenAlex URLs
# ---------------------------------------------------------------------------


BAD_URLS = [
    "",
    "https://example.org/works",
    "http://api.openalex.org/works",
    "https://api.openalex.org",
    "https://api.openalex.org.evil.example/works",
]


@pytest.mark.parametrize("url", BAD_URLS)
def test_bad_url_returns_minus1_without_calling_client(url, monkeypatch):
    def fail_if_called(**kw):
        pytest.fail(f"httpx.Client was called for URL: {url!r}")

    monkeypatch.setattr(openalex.httpx, "Client", fail_if_called)
    assert http_json_get(url, {}, 1.0) == (-1, None)


# ---------------------------------------------------------------------------
# Criterion: A JSON answer
# ---------------------------------------------------------------------------


def test_json_answer_200(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"results": []})

    seen = _use_mock(monkeypatch, handler)
    result = http_json_get(MOCK_URL, {"User-Agent": USER_AGENT}, 1.0)
    assert result == (200, {"results": []})
    assert len(seen) == 1
    req = seen[0]
    assert req.method == "GET"
    assert req.url == httpx.URL(MOCK_URL)
    assert req.headers.get("user-agent") == USER_AGENT


# ---------------------------------------------------------------------------
# Criterion: The key in the header only
# ---------------------------------------------------------------------------


def test_key_in_header_not_in_url(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"results": []})

    seen = _use_mock(monkeypatch, handler)
    headers = openalex_headers("MOCK-openalex-key")
    http_json_get(MOCK_URL, headers, 1.0)
    assert len(seen) == 1
    req = seen[0]
    assert req.headers.get("authorization") == "Bearer MOCK-openalex-key"
    assert "MOCK-openalex-key" not in str(req.url)


# ---------------------------------------------------------------------------
# Criterion: Other statuses
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("status_code,expected", [
    (404, (404, None)),
    (429, (429, None)),
])
def test_non_200_status(status_code, expected, monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code)

    _use_mock(monkeypatch, handler)
    assert http_json_get(MOCK_URL, {}, 1.0) == expected


def test_redirect_302_not_followed(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"Location": OPENALEX_API + "/works"})

    seen = _use_mock(monkeypatch, handler)
    result = http_json_get(MOCK_URL, {}, 1.0)
    assert result == (302, None)
    assert len(seen) == 1


# ---------------------------------------------------------------------------
# Criterion: A bad body
# ---------------------------------------------------------------------------


def test_bad_body_not_json(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"<html>MOCK</html>")

    _use_mock(monkeypatch, handler)
    assert http_json_get(MOCK_URL, {}, 1.0) == (-1, None)


def test_body_too_large(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b'"' + b"a" * MAX_JSON_BYTES + b'"')

    _use_mock(monkeypatch, handler)
    assert http_json_get(MOCK_URL, {}, 1.0) == (-1, None)


# ---------------------------------------------------------------------------
# Criterion: Network errors
# ---------------------------------------------------------------------------


def test_timeout_gives_zero(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("MOCK", request=request)

    _use_mock(monkeypatch, handler)
    assert http_json_get(MOCK_URL, {}, 1.0) == (0, None)


def test_connect_error_gives_minus1(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("MOCK", request=request)

    _use_mock(monkeypatch, handler)
    assert http_json_get(MOCK_URL, {}, 1.0) == (-1, None)


def test_http_json_get_never_raises(monkeypatch):
    """http_json_get raises nothing, regardless of the error."""
    errors = [
        httpx.ReadTimeout("MOCK", request=None),
        httpx.ConnectError("MOCK", request=None),
    ]
    for exc in errors:
        def handler(request: httpx.Request, _exc=exc) -> httpx.Response:
            raise _exc

        _use_mock(monkeypatch, handler)
        # Should not raise
        http_json_get(MOCK_URL, {}, 1.0)


# ---------------------------------------------------------------------------
# Criterion: No new dependency, no print, no logging
# ---------------------------------------------------------------------------


def test_no_print_or_logging_in_openalex_py():
    src_path = Path(__file__).resolve().parent.parent / "app" / "openalex.py"
    source = src_path.read_text(encoding="utf-8")
    assert "print(" not in source, "openalex.py contains print("
    assert "import logging" not in source, "openalex.py contains import logging"
