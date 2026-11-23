"""Tests for http_fetcher.py — one test per acceptance criterion.

All page content, URLs, addresses and headers are MOCK (fictional).
Paths resolved from this test file.
"""

from __future__ import annotations

from pathlib import Path
from typing import Callable

import httpx
import pytest

from app.fetch import (
    USER_AGENT,
    FetchError,
    FetchResponse,
    Fetcher,
    fetch_page,
)
from app.http_fetcher import (
    MAX_REDIRECTS,
    REDIRECT_STATUSES,
    HttpFetcher,
    address_allowed,
)

# ---------------------------------------------------------------------------
# MOCK constants
# ---------------------------------------------------------------------------

# MOCK URL for the main test page
URL = "https://news.example/coffee-study"

HEADERS = {"User-Agent": USER_AGENT, "Accept": "text/html, text/plain"}

# MOCK resolver table — public addresses are only table values, never connected to
_RESOLVER_TABLE: dict[str, list[str]] = {
    "news.example": ["8.8.8.8"],
    "www.news.example": ["8.8.4.4"],
    "journal.example": ["2001:4860:4860::8888"],
    "inside.example": ["10.0.0.5"],
    "mixed.example": ["8.8.8.8", "192.168.1.10"],
    "empty.example": [],
    "localhost": ["127.0.0.1"],
}


def make_resolver() -> tuple[Callable[[str], list[str]], list[str]]:
    """Return a (resolver, asked_names) pair backed by _RESOLVER_TABLE."""
    asked: list[str] = []

    def resolver(host: str) -> list[str]:
        asked.append(host)
        if host in _RESOLVER_TABLE:
            return list(_RESOLVER_TABLE[host])
        raise OSError("MOCK no such host")

    return resolver, asked


# ---------------------------------------------------------------------------
# Request-table helpers
# ---------------------------------------------------------------------------

def page(
    body: bytes = b"<p>MOCK</p>",
    content_type: str = "text/html; charset=utf-8",
    status: int = 200,
    headers: dict | None = None,
) -> httpx.Response:
    """Build a MOCK httpx.Response for a final (non-redirect) answer."""
    h = {"content-type": content_type}
    if headers:
        h.update(headers)
    return httpx.Response(status, headers=h, content=body)


def redirect(to: str, status: int = 302, headers: dict | None = None) -> httpx.Response:
    """Build a MOCK redirect httpx.Response."""
    h = {"location": to}
    if headers:
        h.update(headers)
    return httpx.Response(status, headers=h, content=b"")


def make_transport(table: dict[str, httpx.Response]) -> tuple[httpx.MockTransport, list[httpx.Request]]:
    """Return a MockTransport backed by table, and a list that records requests."""
    received: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        received.append(request)
        key = str(request.url)
        if key in table:
            return table[key]
        # Fallback: 404
        return httpx.Response(404, content=b"MOCK not found")

    return httpx.MockTransport(handler), received


def make_fetcher(
    table: dict[str, httpx.Response],
    allow_loopback: bool = False,
) -> tuple[HttpFetcher, list[httpx.Request], list[str]]:
    """Return (fetcher, received_requests, asked_names)."""
    transport, received = make_transport(table)
    resolver, asked = make_resolver()
    fetcher = HttpFetcher(
        transport=transport,
        resolver=resolver,
        allow_loopback=allow_loopback,
    )
    return fetcher, received, asked


# ---------------------------------------------------------------------------
# Criterion: The interface
# ---------------------------------------------------------------------------

def test_interface():
    transport, _ = make_transport({})
    assert isinstance(HttpFetcher(transport=transport), Fetcher)
    assert MAX_REDIRECTS == 5
    assert REDIRECT_STATUSES == (301, 302, 303, 307, 308)


# ---------------------------------------------------------------------------
# Criterion: One plain request
# ---------------------------------------------------------------------------

def test_one_plain_request():
    body = b"<p>MOCK</p>"
    fetcher, received, _ = make_fetcher({
        URL: page(body=body, content_type="text/html; charset=utf-8"),
    })
    result = fetcher.get(URL, HEADERS, 10.0, 1000)

    assert result == FetchResponse(
        url=URL,
        status=200,
        content_type="text/html; charset=utf-8",
        body=body,
    )
    assert len(received) == 1
    req = received[0]
    assert req.method == "GET"
    assert req.headers["user-agent"] == USER_AGENT
    assert req.headers["accept"] == "text/html, text/plain"


# ---------------------------------------------------------------------------
# Criterion: With fetch_page
# ---------------------------------------------------------------------------

def test_with_fetch_page():
    body = b"<title>T</title><p>Hello <a href='/x'>x</a></p>"
    fetcher, _, _ = make_fetcher({
        URL: page(body=body, content_type="text/html; charset=utf-8"),
    })
    result = fetch_page(URL, fetcher)
    assert result.available is True
    assert result.title == "T"
    assert result.text == "Hello x"
    assert len(result.links) == 1
    assert result.links[0].url == "https://news.example/x"


# ---------------------------------------------------------------------------
# Criterion: Other statuses are returned
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("status_code", [404, 500, 304])
def test_other_statuses_returned(status_code: int):
    fetcher, received, _ = make_fetcher({
        URL: httpx.Response(status_code, content=b"MOCK"),
    })
    result = fetcher.get(URL, HEADERS, 10.0, 1000)
    assert result.status == status_code
    assert len(received) == 1


# ---------------------------------------------------------------------------
# Criterion: Redirects
# ---------------------------------------------------------------------------

def test_redirects():
    # MOCK redirect chain: URL -> www.news.example/a -> /b -> final 200
    table = {
        URL: redirect("https://www.news.example/a", status=301),
        "https://www.news.example/a": redirect("/b", status=308),
        "https://www.news.example/b": page(body=b"<p>MOCK final</p>"),
    }
    fetcher, received, _ = make_fetcher(table)
    result = fetcher.get(URL, HEADERS, 10.0, 1000)
    assert result.url == "https://www.news.example/b"
    assert result.status == 200
    assert len(received) == 3
    assert str(received[0].url) == URL
    assert str(received[1].url) == "https://www.news.example/a"
    assert str(received[2].url) == "https://www.news.example/b"
    for req in received:
        assert req.headers["user-agent"] == USER_AGENT


# ---------------------------------------------------------------------------
# Criterion: The redirect limit
# ---------------------------------------------------------------------------

def test_redirect_limit_success():
    # r0 -> r1 -> r2 -> r3 -> r4 -> r5 (200): 5 redirects, 6 requests total
    table: dict[str, httpx.Response] = {}
    base = "https://news.example/r"
    for i in range(5):
        table[f"{base}{i}"] = redirect(f"{base}{i+1}", status=302)
    table[f"{base}5"] = page(body=b"MOCK", status=200)

    fetcher, received, _ = make_fetcher(table)
    result = fetcher.get(f"{base}0", HEADERS, 10.0, 1000)
    assert result.status == 200
    assert len(received) == 6


def test_redirect_limit_exceeded():
    # r0 -> r1 -> r2 -> r3 -> r4 -> r5 -> r6 (200): 6 redirects → too many
    table: dict[str, httpx.Response] = {}
    base = "https://news.example/r"
    for i in range(6):
        table[f"{base}{i}"] = redirect(f"{base}{i+1}", status=302)
    table[f"{base}6"] = page(body=b"MOCK", status=200)

    fetcher, received, _ = make_fetcher(table)
    with pytest.raises(FetchError):
        fetcher.get(f"{base}0", HEADERS, 10.0, 1000)
    # Exactly 6 requests: r0 through r5; r6 never requested
    assert len(received) == 6


# ---------------------------------------------------------------------------
# Criterion: A redirect away from http
# ---------------------------------------------------------------------------

def test_redirect_away_from_http():
    # MOCK: URL answers 302 to file://
    table = {URL: redirect("file:///etc/passwd", status=302)}
    fetcher, received, _ = make_fetcher(table)
    result = fetcher.get(URL, HEADERS, 10.0, 1000)
    assert result.url == "file:///etc/passwd"
    assert result.status == 302
    assert result.content_type == ""
    assert result.body == b""


def test_redirect_away_from_http_via_fetch_page():
    table = {URL: redirect("file:///etc/passwd", status=302)}
    fetcher, _, _ = make_fetcher(table)
    fp = fetch_page(URL, fetcher)
    assert fp.available is False
    assert fp.reason == "not_http"
    assert fp.final_url == "file:///etc/passwd"


# ---------------------------------------------------------------------------
# Criterion: A redirect to a refused address
# ---------------------------------------------------------------------------

def test_redirect_to_loopback_ip_refused():
    # Redirect to 127.0.0.1 with default allow_loopback=False
    table = {
        URL: redirect("http://127.0.0.1:8200/x", status=302),
        "http://127.0.0.1:8200/x": page(),
    }
    fetcher, received, _ = make_fetcher(table)
    with pytest.raises(FetchError):
        fetcher.get(URL, HEADERS, 10.0, 1000)
    # Handler received exactly 1 request; refused address was never requested
    assert len(received) == 1


def test_redirect_to_refused_hostname():
    # inside.example resolves to 10.0.0.5 — private
    table = {
        URL: redirect("https://inside.example/", status=302),
        "https://inside.example/": page(),
    }
    fetcher, received, _ = make_fetcher(table)
    with pytest.raises(FetchError):
        fetcher.get(URL, HEADERS, 10.0, 1000)
    assert len(received) == 1


# ---------------------------------------------------------------------------
# Criterion: A redirect without Location
# ---------------------------------------------------------------------------

def test_redirect_without_location():
    table = {URL: httpx.Response(302, content=b"MOCK")}
    fetcher, received, _ = make_fetcher(table)
    result = fetcher.get(URL, HEADERS, 10.0, 1000)
    assert result.status == 302
    assert len(received) == 1


# ---------------------------------------------------------------------------
# Criterion: No cookies
# ---------------------------------------------------------------------------

def test_no_cookies():
    # First response sets a cookie; second should NOT receive it
    b_url = "https://news.example/b"
    table = {
        URL: redirect(b_url, status=302, headers={"set-cookie": "sid=MOCK; Path=/"}),
        b_url: page(body=b"<p>MOCK final</p>"),
    }
    fetcher, received, _ = make_fetcher(table)
    fetcher.get(URL, HEADERS, 10.0, 1000)
    assert len(received) == 2
    second_req = received[1]
    # cookie header must not be present
    assert "cookie" not in second_req.headers


# ---------------------------------------------------------------------------
# Criterion: The body limit
# ---------------------------------------------------------------------------

def test_body_limit_stops_early():
    pulled: list[int] = []

    def chunks():
        for _ in range(10):
            pulled.append(1)
            yield b"a" * 1000
        raise RuntimeError("MOCK read too far")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"content-type": "text/plain"}, content=chunks())

    transport = httpx.MockTransport(handler)
    resolver, _ = make_resolver()
    fetcher = HttpFetcher(transport=transport, resolver=resolver)
    result = fetcher.get(URL, HEADERS, 10.0, 2500)
    # max_bytes=2500 → body should be max_bytes+1=2501 bytes at most
    assert len(result.body) == 2501
    # Pulled at most 4 chunks (3*1000=3000 > 2500; 4th pull gives 4000 > 2500)
    assert len(pulled) <= 4


def test_body_limit_exact():
    # Body of exactly 2500 bytes with max_bytes=2500 should be returned whole
    body = b"a" * 2500
    fetcher, _, _ = make_fetcher({URL: page(body=body, content_type="text/plain")})
    result = fetcher.get(URL, HEADERS, 10.0, 2500)
    assert len(result.body) == 2500
    assert result.body == body


# ---------------------------------------------------------------------------
# Criterion: Addresses
# ---------------------------------------------------------------------------

def test_address_allowed_false_cases():
    refused = [
        "127.0.0.1",
        "::1",
        "::ffff:127.0.0.1",
        "10.0.0.5",
        "172.16.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",
        "0.0.0.0",
        "::",
        "fc00::1",
        "fe80::1%eth0",
        "224.0.0.1",
        "not an address",
        "",
    ]
    for addr in refused:
        assert address_allowed(addr) is False, f"Expected False for {addr!r}"


def test_address_allowed_true_cases():
    allowed = ["8.8.8.8", "2001:4860:4860::8888"]
    for addr in allowed:
        assert address_allowed(addr) is True, f"Expected True for {addr!r}"


def test_address_allowed_loopback_with_flag():
    # With allow_loopback=True: loopback addresses are allowed
    for addr in ("127.0.0.1", "::1", "::ffff:127.0.0.1"):
        assert address_allowed(addr, allow_loopback=True) is True, f"Expected True for {addr!r}"
    # Private and special still refused even with allow_loopback=True
    for addr in ("10.0.0.5", "0.0.0.0", "169.254.169.254"):
        assert address_allowed(addr, allow_loopback=True) is False, f"Expected False for {addr!r}"


# ---------------------------------------------------------------------------
# Criterion: The loopback setting
# ---------------------------------------------------------------------------

def test_loopback_refused_by_default():
    # 127.0.0.1 refused by default
    table = {"http://127.0.0.1:8200/coffee-news.html": page()}
    transport, received = make_transport(table)
    _, asked = make_resolver()

    class IdentityResolver:
        def __init__(self) -> None:
            self.asked: list[str] = []

        def __call__(self, host: str) -> list[str]:
            self.asked.append(host)
            return _RESOLVER_TABLE.get(host, [])

    ir = IdentityResolver()
    fetcher = HttpFetcher(transport=transport, resolver=ir, allow_loopback=False)
    with pytest.raises(FetchError):
        fetcher.get("http://127.0.0.1:8200/coffee-news.html", HEADERS, 10.0, 1000)
    # Handler received nothing, resolver not asked (IP address)
    assert len(received) == 0
    assert len(ir.asked) == 0


def test_loopback_allowed_with_flag_ip():
    # With allow_loopback=True, 127.0.0.1 works; resolver not asked (IP)
    table = {"http://127.0.0.1:8200/coffee-news.html": page(body=b"MOCK ok")}
    transport, received = make_transport(table)
    ir_asked: list[str] = []

    def resolver(host: str) -> list[str]:
        ir_asked.append(host)
        return _RESOLVER_TABLE.get(host, [])

    fetcher = HttpFetcher(transport=transport, resolver=resolver, allow_loopback=True)
    result = fetcher.get("http://127.0.0.1:8200/coffee-news.html", HEADERS, 10.0, 1000)
    assert result.status == 200
    assert len(ir_asked) == 0


def test_loopback_allowed_with_flag_hostname():
    # localhost resolved to 127.0.0.1 by table; with allow_loopback=True, works
    table = {"http://localhost:8200/x": page(body=b"MOCK ok")}
    transport, received = make_transport(table)
    resolver, asked = make_resolver()
    fetcher = HttpFetcher(transport=transport, resolver=resolver, allow_loopback=True)
    result = fetcher.get("http://localhost:8200/x", HEADERS, 10.0, 1000)
    assert result.status == 200


# ---------------------------------------------------------------------------
# Criterion: Refused names
# ---------------------------------------------------------------------------

def test_refused_names():
    refused_urls = [
        "https://inside.example/x",   # 10.0.0.5 — private
        "https://mixed.example/x",    # 8.8.8.8 + 192.168.1.10 — mixed
        "https://empty.example/x",    # resolves to []
        "https://nowhere.example/x",  # not in table → OSError
    ]
    for test_url in refused_urls:
        fetcher, received, _ = make_fetcher({test_url: page()})
        with pytest.raises(FetchError):
            fetcher.get(test_url, HEADERS, 10.0, 1000)
        assert len(received) == 0, f"Handler should not be called for {test_url}"


def test_refused_inside_via_fetch_page():
    fetcher, _, _ = make_fetcher({"https://inside.example/x": page()})
    fp = fetch_page("https://inside.example/x", fetcher)
    assert fp.available is False
    assert fp.reason == "fetch_failed"
    assert fp.final_url is None


# ---------------------------------------------------------------------------
# Criterion: Transport errors
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("exc_class,exc_arg", [
    (httpx.ConnectTimeout, "MOCK"),
    (httpx.ReadTimeout, "MOCK"),
    (httpx.ConnectError, "MOCK"),
])
def test_transport_errors(exc_class, exc_arg):
    def handler(request: httpx.Request) -> httpx.Response:
        raise exc_class(exc_arg)

    transport = httpx.MockTransport(handler)
    resolver, _ = make_resolver()
    fetcher = HttpFetcher(transport=transport, resolver=resolver)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(URL, HEADERS, 10.0, 1000)
    # Error message must not contain the hostname
    assert "news.example" not in str(exc_info.value)


# ---------------------------------------------------------------------------
# Criterion: Not http
# ---------------------------------------------------------------------------

def test_not_http():
    fetcher, received, _ = make_fetcher({})
    with pytest.raises(FetchError):
        fetcher.get("ftp://files.example/x", HEADERS, 10.0, 1000)
    assert len(received) == 0


# ---------------------------------------------------------------------------
# Criterion: The time limit is passed
# ---------------------------------------------------------------------------

def test_time_limit_passed():
    received_requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        received_requests.append(request)
        return page(body=b"MOCK")

    transport = httpx.MockTransport(handler)
    resolver, _ = make_resolver()
    fetcher = HttpFetcher(transport=transport, resolver=resolver)
    fetcher.get(URL, HEADERS, 7.5, 1000)
    assert len(received_requests) == 1
    timeout_ext = received_requests[0].extensions.get("timeout")
    assert timeout_ext == {"connect": 7.5, "read": 7.5, "write": 7.5, "pool": 7.5}


# ---------------------------------------------------------------------------
# Criterion: How clients are built
# ---------------------------------------------------------------------------

def test_how_clients_are_built(monkeypatch):
    # Three-address redirect chain (same as test_redirects)
    table = {
        URL: redirect("https://www.news.example/a", status=301),
        "https://www.news.example/a": redirect("/b", status=308),
        "https://www.news.example/b": page(body=b"<p>MOCK final</p>"),
    }
    mock_transport, _ = make_transport(table)
    resolver, _ = make_resolver()

    built_kwargs: list[dict] = []
    real = httpx.Client

    def wrapper(**kwargs):  # type: ignore[no-untyped-def]
        built_kwargs.append(kwargs)
        return real(**kwargs)

    monkeypatch.setattr(httpx, "Client", wrapper)

    fetcher = HttpFetcher(transport=mock_transport, resolver=resolver)
    fetcher.get(URL, HEADERS, 10.0, 1000)

    assert len(built_kwargs) == 3
    for kwargs in built_kwargs:
        assert kwargs["follow_redirects"] is False
        assert kwargs["trust_env"] is False
        assert kwargs["timeout"] == 10.0
        assert kwargs["transport"] is mock_transport


# ---------------------------------------------------------------------------
# Criterion: A Location that cannot be joined
# ---------------------------------------------------------------------------

def test_bad_location_raises_fetch_error():
    # location: http://a]b/ is a malformed URL
    table = {URL: redirect("http://a]b/", status=302)}
    fetcher, _, _ = make_fetcher(table)
    with pytest.raises(FetchError):
        fetcher.get(URL, HEADERS, 10.0, 1000)


def test_bad_location_via_fetch_page():
    table = {URL: redirect("http://a]b/", status=302)}
    fetcher, _, _ = make_fetcher(table)
    fp = fetch_page(URL, fetcher)
    assert fp.available is False
    assert fp.reason == "fetch_failed"


# ---------------------------------------------------------------------------
# Criterion: Fixed messages, case by case
# ---------------------------------------------------------------------------

def test_fixed_message_not_http_ftp():
    fetcher, _, _ = make_fetcher({})
    with pytest.raises(FetchError) as exc_info:
        fetcher.get("ftp://files.example/x", HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "address not allowed"


def test_fixed_message_loopback_default():
    table = {"http://127.0.0.1:8200/x": page()}
    transport, _ = make_transport(table)
    resolver, _ = make_resolver()
    fetcher = HttpFetcher(transport=transport, resolver=resolver, allow_loopback=False)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get("http://127.0.0.1:8200/x", HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "address not allowed"


def test_fixed_message_refused_redirect_loopback():
    table = {
        URL: redirect("http://127.0.0.1:8200/x", status=302),
        "http://127.0.0.1:8200/x": page(),
    }
    fetcher, _, _ = make_fetcher(table)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(URL, HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "address not allowed"


def test_fixed_message_refused_redirect_inside():
    table = {
        URL: redirect("https://inside.example/", status=302),
        "https://inside.example/": page(),
    }
    fetcher, _, _ = make_fetcher(table)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(URL, HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "address not allowed"


def test_fixed_message_inside():
    fetcher, _, _ = make_fetcher({"https://inside.example/x": page()})
    with pytest.raises(FetchError) as exc_info:
        fetcher.get("https://inside.example/x", HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "address not allowed"


def test_fixed_message_mixed():
    fetcher, _, _ = make_fetcher({"https://mixed.example/x": page()})
    with pytest.raises(FetchError) as exc_info:
        fetcher.get("https://mixed.example/x", HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "address not allowed"


def test_fixed_message_empty():
    fetcher, _, _ = make_fetcher({"https://empty.example/x": page()})
    with pytest.raises(FetchError) as exc_info:
        fetcher.get("https://empty.example/x", HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "address not allowed"


def test_fixed_message_nowhere():
    fetcher, _, _ = make_fetcher({"https://nowhere.example/x": page()})
    with pytest.raises(FetchError) as exc_info:
        fetcher.get("https://nowhere.example/x", HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "host could not be resolved"


@pytest.mark.parametrize("exc_class", [
    httpx.ConnectTimeout,
    httpx.ReadTimeout,
    httpx.ConnectError,
])
def test_fixed_message_transport_error(exc_class):
    def handler(request: httpx.Request) -> httpx.Response:
        raise exc_class("MOCK")

    transport = httpx.MockTransport(handler)
    resolver, _ = make_resolver()
    fetcher = HttpFetcher(transport=transport, resolver=resolver)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(URL, HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "request failed"


def test_fixed_message_bad_location():
    table = {URL: redirect("http://a]b/", status=302)}
    fetcher, _, _ = make_fetcher(table)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(URL, HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "request failed"


def test_fixed_message_too_many_redirects():
    table: dict[str, httpx.Response] = {}
    base = "https://news.example/r"
    for i in range(6):
        table[f"{base}{i}"] = redirect(f"{base}{i+1}", status=302)
    table[f"{base}6"] = page()

    fetcher, _, _ = make_fetcher(table)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(f"{base}0", HEADERS, 10.0, 1000)
    assert str(exc_info.value) == "too many redirects"


def test_fixed_message_cause_is_none():
    """All FetchErrors from this module have __cause__ is None and __suppress_context__ is True."""
    cases: list[tuple[str, dict[str, httpx.Response]]] = [
        ("ftp://files.example/x", {}),
        ("http://127.0.0.1:8200/x", {"http://127.0.0.1:8200/x": page()}),
        # refused redirect to loopback IP
        (URL, {URL: redirect("http://127.0.0.1:8200/x", status=302), "http://127.0.0.1:8200/x": page()}),
        # refused redirect to private hostname
        (URL, {URL: redirect("https://inside.example/", status=302), "https://inside.example/": page()}),
        ("https://inside.example/x", {"https://inside.example/x": page()}),
        ("https://mixed.example/x", {"https://mixed.example/x": page()}),
        ("https://empty.example/x", {"https://empty.example/x": page()}),
        ("https://nowhere.example/x", {"https://nowhere.example/x": page()}),
    ]
    for test_url, tbl in cases:
        fetcher, _, _ = make_fetcher(tbl)
        with pytest.raises(FetchError) as exc_info:
            fetcher.get(test_url, HEADERS, 10.0, 1000)
        err = exc_info.value
        assert err.__cause__ is None, f"__cause__ not None for {test_url}"
        assert err.__suppress_context__ is True, f"__suppress_context__ False for {test_url}"


@pytest.mark.parametrize("exc_class", [
    httpx.ConnectTimeout,
    httpx.ReadTimeout,
    httpx.ConnectError,
])
def test_transport_error_cause_is_none(exc_class):
    def handler(request: httpx.Request) -> httpx.Response:
        raise exc_class("MOCK")

    transport = httpx.MockTransport(handler)
    resolver, _ = make_resolver()
    fetcher = HttpFetcher(transport=transport, resolver=resolver)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(URL, HEADERS, 10.0, 1000)
    err = exc_info.value
    assert err.__cause__ is None
    assert err.__suppress_context__ is True


def test_bad_location_cause_is_none():
    table = {URL: redirect("http://a]b/", status=302)}
    fetcher, _, _ = make_fetcher(table)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(URL, HEADERS, 10.0, 1000)
    err = exc_info.value
    assert err.__cause__ is None
    assert err.__suppress_context__ is True


def test_too_many_redirects_cause_is_none():
    table: dict[str, httpx.Response] = {}
    base = "https://news.example/r"
    for i in range(6):
        table[f"{base}{i}"] = redirect(f"{base}{i+1}", status=302)
    table[f"{base}6"] = page()
    fetcher, _, _ = make_fetcher(table)
    with pytest.raises(FetchError) as exc_info:
        fetcher.get(f"{base}0", HEADERS, 10.0, 1000)
    err = exc_info.value
    assert err.__cause__ is None
    assert err.__suppress_context__ is True


# ---------------------------------------------------------------------------
# Criterion: http_fetcher.py does not contain forbidden strings
# ---------------------------------------------------------------------------

def test_http_fetcher_py_no_forbidden_strings():
    http_fetcher_py = Path(__file__).resolve().parent.parent / "app" / "http_fetcher.py"
    source = http_fetcher_py.read_text(encoding="utf-8")
    forbidden = [
        "print(",
        "import logging",
        "open(",
        "sqlite3",
        "follow_redirects=True",
        "trust_env=True",
        "verify=False",
    ]
    for token in forbidden:
        assert token not in source, f"http_fetcher.py must not contain: {token!r}"
