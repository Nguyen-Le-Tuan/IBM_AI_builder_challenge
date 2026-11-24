"""Tests for fetch.py — one test per acceptance criterion.

All page content, URLs and text are MOCK (fictional).
Paths are resolved relative to this test file.
"""

import hashlib
from pathlib import Path

import pytest

from app.fetch import (
    ACCEPTED_TYPES,
    FETCH_TIMEOUT_SECONDS,
    MAX_PAGE_BYTES,
    USER_AGENT,
    FakeFetcher,
    FetchError,
    FetchResponse,
    FetchedPage,
    Fetcher,
    Link,
    fetch_page,
    html_to_text,
)

# ---------------------------------------------------------------------------
# MOCK constants used by all tests
# ---------------------------------------------------------------------------

# MOCK URL for the main test page
PAGE_URL = "https://news.example/coffee-study"

# MOCK HTML copied character for character from the brief
HTML = """\
<!doctype html><html><head><title> News Example: 
coffee study </title><style>p { color: red }</style><script>var x = "<p>hidden</p>";</script></head>
<body><h1>Coffee and memory</h1><p>Daily coffee was associated with a lower
incidence of dementia, <a href="https://journal.example/abs/123">published in Journal Example</a>.</p>
<p>The study was done in <b>aged mice</b>.<br>Read more:</p><ul><li><a href="/related">Related</a></li><li><a href="mailto:x@news.example">Mail</a></li><li><a href="https://journal.example/abs/123">again</a></li></ul>
<noscript>Enable JavaScript</noscript><p>Fish &amp; chips &eacute;</p></body></html>"""


def ok(body: bytes, content_type: str = "text/html; charset=utf-8", url: str = PAGE_URL, status: int = 200) -> FetchResponse:
    """Helper to build a FetchResponse."""
    return FetchResponse(url=url, status=status, content_type=content_type, body=body)


# ---------------------------------------------------------------------------
# Criterion: Title, text and links
# ---------------------------------------------------------------------------

def test_html_to_text_title_text_links():
    title, text, links = html_to_text(HTML, PAGE_URL)

    # Title
    assert title == "News Example: coffee study"

    # Eight paragraphs
    expected_paragraphs = [
        "Coffee and memory",
        "Daily coffee was associated with a lower incidence of dementia, published in Journal Example.",
        "The study was done in aged mice.",
        "Read more:",
        "Related",
        "Mail",
        "again",
        "Fish & chips é",
    ]
    assert text == "\n\n".join(expected_paragraphs)

    # Exactly two links
    assert len(links) == 2
    assert links[0] == Link(url="https://journal.example/abs/123", anchor_text="published in Journal Example")
    assert links[1] == Link(url="https://news.example/related", anchor_text="Related")


# ---------------------------------------------------------------------------
# Criterion: Skipped text
# ---------------------------------------------------------------------------

def test_html_to_text_skipped_elements():
    _, text, _ = html_to_text(HTML, PAGE_URL)
    assert "hidden" not in text
    assert "color: red" not in text
    assert "Enable JavaScript" not in text
    assert "var x" not in text


# ---------------------------------------------------------------------------
# Criterion: No title
# ---------------------------------------------------------------------------

def test_html_to_text_no_title():
    result = html_to_text("<p>One</p><p> </p><div>Two<br/>Three</div>", PAGE_URL)
    assert result == (None, "One\n\nTwo\n\nThree", [])


# ---------------------------------------------------------------------------
# Criterion: Malformed HTML
# ---------------------------------------------------------------------------

def test_html_to_text_malformed():
    title, text, links = html_to_text("<p>Open <b>bold <a href='/x'>link", PAGE_URL)
    # Does not raise; text is exactly "Open bold link"
    assert text == "Open bold link"
    # Unclosed anchor: link is still recorded (finding #2)
    assert Link(url="https://news.example/x", anchor_text="link") in links


# ---------------------------------------------------------------------------
# Criterion: An available page
# ---------------------------------------------------------------------------

def test_fetch_page_available():
    body = HTML.encode("utf-8")
    fake = FakeFetcher({PAGE_URL: ok(body)})
    page = fetch_page(PAGE_URL, fake)

    assert len(fake.calls) == 1
    assert page.available is True
    assert page.reason is None
    assert page.final_url == PAGE_URL
    assert page.title == "News Example: coffee study"
    assert page.sha256 == hashlib.sha256(body).hexdigest()

    # Check paragraphs
    expected_paragraphs = [
        "Coffee and memory",
        "Daily coffee was associated with a lower incidence of dementia, published in Journal Example.",
        "The study was done in aged mice.",
        "Read more:",
        "Related",
        "Mail",
        "again",
        "Fish & chips é",
    ]
    assert page.text == "\n\n".join(expected_paragraphs)

    assert len(page.links) == 2
    assert page.links[0] == Link(url="https://journal.example/abs/123", anchor_text="published in Journal Example")
    assert page.links[1] == Link(url="https://news.example/related", anchor_text="Related")


# ---------------------------------------------------------------------------
# Criterion: The request
# ---------------------------------------------------------------------------

def test_fetch_page_request_parameters():
    body = HTML.encode("utf-8")
    fake = FakeFetcher({PAGE_URL: ok(body)})
    fetch_page(PAGE_URL, fake)

    assert len(fake.calls) == 1
    called_url, called_headers, called_timeout, called_max_bytes = fake.calls[0]
    assert called_url == PAGE_URL
    assert called_headers == {"User-Agent": USER_AGENT, "Accept": "text/html, text/plain"}
    assert called_timeout == 10.0
    assert called_max_bytes == 2_000_000
    assert USER_AGENT == "InlineEvidenceHighlights/0.1 (student research prototype)"


# ---------------------------------------------------------------------------
# Criterion: Not http
# ---------------------------------------------------------------------------

def test_fetch_page_not_http():
    # MOCK non-http URLs
    fake = FakeFetcher({PAGE_URL: ok(HTML.encode("utf-8"))})
    for bad_url in ["ftp://files.example/x", "javascript:alert(1)", "news.example/a"]:
        page = fetch_page(bad_url, fake)
        assert page.available is False, f"Expected unavailable for {bad_url}"
        assert page.reason == "not_http", f"Expected not_http for {bad_url}"

    # Fetcher was not called for any of these
    assert len(fake.calls) == 0


# ---------------------------------------------------------------------------
# Criterion: No response
# ---------------------------------------------------------------------------

def test_fetch_page_fetch_failed_error():
    fake = FakeFetcher({PAGE_URL: FetchError("MOCK timeout")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is False
    assert page.reason == "fetch_failed"
    assert page.final_url is None


def test_fetch_page_fetch_failed_missing_key():
    # Address not in table also gives fetch_failed
    fake = FakeFetcher({})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is False
    assert page.reason == "fetch_failed"
    assert page.final_url is None


# ---------------------------------------------------------------------------
# Criterion: A redirect away from http
# ---------------------------------------------------------------------------

def test_fetch_page_redirect_to_non_http():
    # MOCK response whose final url is a file:// URL
    fake = FakeFetcher({
        PAGE_URL: FetchResponse(
            url="file:///etc/passwd",
            status=200,
            content_type="text/html",
            body=b"<p>MOCK</p>",
        )
    })
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is False
    assert page.reason == "not_http"
    assert page.final_url == "file:///etc/passwd"


# ---------------------------------------------------------------------------
# Criterion: Other statuses
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("status_code", [204, 301, 403, 404, 500])
def test_fetch_page_http_status(status_code):
    fake = FakeFetcher({
        PAGE_URL: FetchResponse(
            url=PAGE_URL,
            status=status_code,
            content_type="text/html",
            body=b"MOCK",
        )
    })
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is False
    assert page.reason == "http_status"


# ---------------------------------------------------------------------------
# Criterion: Too large
# ---------------------------------------------------------------------------

def test_fetch_page_too_large():
    # MAX_PAGE_BYTES + 1 bytes → too_large
    big_body = b"a" * (MAX_PAGE_BYTES + 1)
    fake = FakeFetcher({PAGE_URL: ok(big_body, content_type="text/plain")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is False
    assert page.reason == "too_large"


def test_fetch_page_exactly_max_bytes():
    # Exactly MAX_PAGE_BYTES bytes of 'a' with text/plain → available
    exact_body = b"a" * MAX_PAGE_BYTES
    fake = FakeFetcher({PAGE_URL: ok(exact_body, content_type="text/plain")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True


# ---------------------------------------------------------------------------
# Criterion: Types
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("content_type", ["application/pdf", "image/png", ""])
def test_fetch_page_unsupported_type(content_type):
    fake = FakeFetcher({PAGE_URL: ok(b"MOCK body", content_type=content_type)})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is False
    assert page.reason == "unsupported_type"


def test_fetch_page_uppercase_text_html():
    # TEXT/HTML; Charset="UTF-8" should be accepted as HTML (not as text/plain)
    body = b"<p>MOCK</p>"
    fake = FakeFetcher({PAGE_URL: ok(body, content_type='TEXT/HTML; Charset="UTF-8"')})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    # Only HTML parsing produces "MOCK" without the tags; text/plain would give "<p>MOCK</p>"
    assert page.text == "MOCK"


# ---------------------------------------------------------------------------
# Criterion: Charsets
# ---------------------------------------------------------------------------

def test_fetch_page_charset_latin1():
    body = "Café".encode("latin-1")
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain; charset=iso-8859-1")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.text == "Café"
    assert page.sha256 == hashlib.sha256(body).hexdigest()


def test_fetch_page_charset_latin1_uppercase():
    # Same but Charset=ISO-8859-1 (uppercase parameter name)
    body = "Café".encode("latin-1")
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain; Charset=ISO-8859-1")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.text == "Café"


def test_fetch_page_no_charset_fallback():
    # b"caf\xff" with text/plain (no charset) → starts with 'caf', contains U+FFFD
    body = b"caf\xff"
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.text.startswith("caf")
    assert "\ufffd" in page.text


def test_fetch_page_unknown_charset_fallback():
    # charset 'no-such-charset' falls back to utf-8
    body = b"MOCK text"
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain; charset=no-such-charset")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.text == "MOCK text"


def test_fetch_page_charset_undefined():
    # charset=undefined raises UnicodeError in some Python builds; must still return available page
    body = b"MOCK"
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain; charset=undefined")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.text == "MOCK"


def test_fetch_page_charset_single_quotes():
    # Finding #5 regression: single-quoted charset must be stripped correctly
    body = "Café".encode("latin-1")
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain; charset='iso-8859-1'")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.text == "Café"


# ---------------------------------------------------------------------------
# Criterion: Malformed href regression (finding #4)
# ---------------------------------------------------------------------------

def test_html_to_text_malformed_href():
    # An href such as "http://[" is malformed; urljoin may raise ValueError.
    # html_to_text must not raise; the bad link is silently skipped.
    html = '<p>text <a href="http://[">bad link</a> end</p>'
    title, text, links = html_to_text(html, PAGE_URL)
    # Does not raise
    assert "text" in text
    assert "bad link" in text
    assert links == []


# ---------------------------------------------------------------------------
# Criterion: Links after a redirect
# ---------------------------------------------------------------------------

def test_fetch_page_links_after_redirect():
    # MOCK redirect: requested PAGE_URL, final_url is www.news.example
    final = "https://www.news.example/coffee-study"
    body = HTML.encode("utf-8")
    fake = FakeFetcher({
        PAGE_URL: FetchResponse(
            url=final,
            status=200,
            content_type="text/html; charset=utf-8",
            body=body,
        )
    })
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.final_url == final
    # /related resolved against final base → https://www.news.example/related
    assert Link(url="https://www.news.example/related", anchor_text="Related") in page.links


# ---------------------------------------------------------------------------
# Criterion: Plain text
# ---------------------------------------------------------------------------

def test_fetch_page_plain_text():
    body = "  line one\r\nline two  \r\n".encode("utf-8")
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain")})
    page = fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1
    assert page.available is True
    assert page.text == "line one\nline two"
    assert page.title is None
    assert page.links == []


# ---------------------------------------------------------------------------
# Criterion: Unavailable pages carry nothing
# ---------------------------------------------------------------------------

def test_unavailable_pages_carry_nothing():
    # Collect all unavailable scenarios and verify they carry no content
    scenarios = [
        # not_http
        (FakeFetcher({}), "ftp://files.example/x"),
        # fetch_failed (error)
        (FakeFetcher({PAGE_URL: FetchError("MOCK")}), PAGE_URL),
        # fetch_failed (missing key)
        (FakeFetcher({}), PAGE_URL),
        # http_status 404
        (FakeFetcher({PAGE_URL: FetchResponse(url=PAGE_URL, status=404, content_type="text/html", body=b"MOCK")}), PAGE_URL),
        # too_large
        (FakeFetcher({PAGE_URL: ok(b"a" * (MAX_PAGE_BYTES + 1), content_type="text/plain")}), PAGE_URL),
        # unsupported_type
        (FakeFetcher({PAGE_URL: ok(b"MOCK", content_type="application/pdf")}), PAGE_URL),
        # not_http after redirect
        (FakeFetcher({PAGE_URL: FetchResponse(url="file:///etc/passwd", status=200, content_type="text/html", body=b"MOCK")}), PAGE_URL),
    ]
    for fake, test_url in scenarios:
        page = fetch_page(test_url, fake)
        assert page.available is False
        assert page.title is None, f"Expected title=None for reason={page.reason}"
        assert page.text == "", f"Expected text='' for reason={page.reason}"
        assert page.links == [], f"Expected links=[] for reason={page.reason}"
        assert page.sha256 is None, f"Expected sha256=None for reason={page.reason}"


# ---------------------------------------------------------------------------
# Criterion: One call, no second try
# ---------------------------------------------------------------------------

def test_one_call_no_second_try():
    # In all scenarios where the fetcher IS called, it is called exactly once.
    # Success case
    body = HTML.encode("utf-8")
    fake = FakeFetcher({PAGE_URL: ok(body)})
    fetch_page(PAGE_URL, fake)
    assert len(fake.calls) == 1, "success: fetcher called more than once"

    # FetchError: also called exactly once
    fake2 = FakeFetcher({PAGE_URL: FetchError("MOCK error")})
    fetch_page(PAGE_URL, fake2)
    assert len(fake2.calls) == 1, "fetch_failed: fetcher called more than once"

    # Non-200 status (http_status)
    fake3 = FakeFetcher({PAGE_URL: FetchResponse(url=PAGE_URL, status=404, content_type="text/html", body=b"MOCK")})
    fetch_page(PAGE_URL, fake3)
    assert len(fake3.calls) == 1, "http_status: fetcher called more than once"

    # Too large (too_large)
    fake4 = FakeFetcher({PAGE_URL: ok(b"a" * (MAX_PAGE_BYTES + 1), content_type="text/plain")})
    fetch_page(PAGE_URL, fake4)
    assert len(fake4.calls) == 1, "too_large: fetcher called more than once"

    # Unsupported type (unsupported_type)
    fake5 = FakeFetcher({PAGE_URL: ok(b"MOCK", content_type="application/pdf")})
    fetch_page(PAGE_URL, fake5)
    assert len(fake5.calls) == 1, "unsupported_type: fetcher called more than once"

    # Redirect to non-http (not_http after redirect)
    fake6 = FakeFetcher({PAGE_URL: FetchResponse(url="file:///etc/passwd", status=200, content_type="text/html", body=b"MOCK")})
    fetch_page(PAGE_URL, fake6)
    assert len(fake6.calls) == 1, "non-http redirect: fetcher called more than once"


# ---------------------------------------------------------------------------
# Criterion: FakeFetcher is an instance of Fetcher
# ---------------------------------------------------------------------------

def test_fake_fetcher_isinstance_fetcher():
    assert isinstance(FakeFetcher({}), Fetcher)


# ---------------------------------------------------------------------------
# Criterion: fetch.py does not contain forbidden strings
# ---------------------------------------------------------------------------

def test_fetch_py_no_forbidden_strings():
    fetch_py = Path(__file__).resolve().parent.parent / "app" / "fetch.py"
    source = fetch_py.read_text(encoding="utf-8")
    forbidden = [
        "print(",
        "import logging",
        "httpx",
        "import socket",
        "urllib.request",
        "http.client",
        "open(",
        "sqlite3",
    ]
    for token in forbidden:
        assert token not in source, f"fetch.py must not contain: {token!r}"


# ---------------------------------------------------------------------------
# Criterion: Later title elements are not text
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("html,expected", [
    # A later title is not text
    (
        "<title>A</title><title>B</title><p>x</p>",
        ("A", "x", []),
    ),
    # An empty first title stays first; later title does not replace it
    (
        "<title></title><title>B</title><p>x</p>",
        (None, "x", []),
    ),
    # A later title between paragraphs is not text
    (
        "<title>A</title><p>x</p><title>B</title><p>y</p>",
        ("A", "x\n\ny", []),
    ),
    # A later title inside a link: its data is neither text nor anchor text
    (
        '<title>A</title><p><a href="/l">x<title>B</title></a></p>',
        ("A", "x", [Link(url="https://news.example/l", anchor_text="x")]),
    ),
    # A title does not end a paragraph
    (
        "<title>A</title><p>a<title>B</title>b</p>",
        ("A", "ab", []),
    ),
])
def test_html_to_text_later_titles_skipped(html, expected):
    result = html_to_text(html, PAGE_URL)
    assert result == expected
