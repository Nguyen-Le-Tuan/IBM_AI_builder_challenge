"""Tests for page_date.py and fetch_page publication-date integration.

All page content, URLs and HTML are MOCK (fictional).
Paths are resolved relative to this test file.
"""

from pathlib import Path

from app.fetch import FakeFetcher, FetchError, FetchResponse, FetchedPage, fetch_page
from app.page_date import MAX_DATE_CHARS, find_published_at

# MOCK URL
PAGE_URL = "https://news.example/coffee-study"


def ok(body: bytes, content_type: str = "text/html; charset=utf-8", url: str = PAGE_URL, status: int = 200) -> FetchResponse:
    """Helper to build a FetchResponse."""
    return FetchResponse(url=url, status=status, content_type=content_type, body=body)


# ---------------------------------------------------------------------------
# Criterion: meta wins over time (both present, meta first)
# ---------------------------------------------------------------------------

def test_meta_wins_over_time_meta_first():
    html = '<html><head><meta property="article:published_time" content="2026-11-08T09:30:00Z"></head><body><time datetime="2026-10-01">1 Oct</time></body></html>'
    assert find_published_at(html) == "2026-11-08T09:30:00Z"


# ---------------------------------------------------------------------------
# Criterion: time candidate when no meta
# ---------------------------------------------------------------------------

def test_time_candidate_no_meta():
    html = '<p><time>no attribute</time><time datetime>empty</time><time datetime=" 2026-10-29 ">29 Oct</time><time datetime="2026-01-01"></time></p>'
    assert find_published_at(html) == "2026-10-29"


# ---------------------------------------------------------------------------
# Criterion: meta wins even when it comes after the time element
# ---------------------------------------------------------------------------

def test_meta_wins_even_after_time():
    html = '<time datetime="2026-01-01"></time><meta property="article:published_time" content="2026-02-02" />'
    assert find_published_at(html) == "2026-02-02"


# ---------------------------------------------------------------------------
# Criterion: case-insensitivity for property and tag names
# ---------------------------------------------------------------------------

def test_meta_case_insensitive():
    html = '<META PROPERTY=" Article:Published_Time " CONTENT="2026-03-03">'
    assert find_published_at(html) == "2026-03-03"


# ---------------------------------------------------------------------------
# Criterion: values that do not count are skipped
# ---------------------------------------------------------------------------

def test_invalid_meta_values_skipped_falls_through_to_time():
    html = '<meta property="article:published_time" content=""><meta property="article:published_time" content="yesterday"><time datetime="2026-04-04"></time>'
    assert find_published_at(html) == "2026-04-04"


def test_first_valid_meta_wins():
    html = '<meta property="article:published_time" content="yesterday"><meta property="article:published_time" content="2026-04-05"><meta property="article:published_time" content="2026-04-06">'
    assert find_published_at(html) == "2026-04-05"


def test_time_non_date_values_skipped():
    html = '<time datetime="10:30"></time><time datetime="2026-04-04"></time>'
    assert find_published_at(html) == "2026-04-04"


# ---------------------------------------------------------------------------
# Criterion: only "property" attribute counts, not "name"
# ---------------------------------------------------------------------------

def test_meta_name_does_not_count():
    html = '<meta name="article:published_time" content="2026-05-05">'
    assert find_published_at(html) == ""


def test_meta_modified_time_does_not_count():
    html = '<meta property="article:modified_time" content="2026-05-05">'
    assert find_published_at(html) == ""


# ---------------------------------------------------------------------------
# Criterion: length boundary (MAX_DATE_CHARS = 64)
# ---------------------------------------------------------------------------

def test_length_exactly_64_accepted():
    # "2026-06-06" = 10 chars + 54 x's = 64 chars total
    value = "2026-06-06" + "x" * 54
    assert len(value) == 64
    html = f'<time datetime="{value}"></time>'
    assert find_published_at(html) == value


def test_length_65_rejected():
    # "2026-06-06" = 10 chars + 55 x's = 65 chars total
    value = "2026-06-06" + "x" * 55
    assert len(value) == 65
    html = f'<time datetime="{value}"></time>'
    assert find_published_at(html) == ""


# ---------------------------------------------------------------------------
# Criterion: character references in attribute values are decoded
# ---------------------------------------------------------------------------

def test_char_refs_decoded():
    html = '<meta property="article:published_time" content="2026-11-08T09:30:00&#43;01:00">'
    assert find_published_at(html) == "2026-11-08T09:30:00+01:00"


# ---------------------------------------------------------------------------
# Criterion: no date in various edge cases
# ---------------------------------------------------------------------------

def test_date_in_text_not_read():
    assert find_published_at("<p>Published 2026-11-08</p>") == ""


def test_empty_html():
    assert find_published_at("") == ""


def test_non_yyyy_mm_dd_format_not_counted():
    assert find_published_at("<time datetime='08/11/2026'>") == ""


# ---------------------------------------------------------------------------
# Criterion: fetch_page with HTML containing meta date
# ---------------------------------------------------------------------------

def test_fetch_page_html_with_meta_date():
    body = b'<html><head><meta property="article:published_time" content="2026-11-08"></head><body></body></html>'
    fake = FakeFetcher({PAGE_URL: ok(body)})
    page = fetch_page(PAGE_URL, fake)
    assert page.available is True
    assert page.published_at == "2026-11-08"


# ---------------------------------------------------------------------------
# Criterion: fetch_page published_at "" for various cases
# ---------------------------------------------------------------------------

def test_fetch_page_html_no_date():
    body = b"<html><head><title>No date</title></head><body><p>MOCK content</p></body></html>"
    fake = FakeFetcher({PAGE_URL: ok(body)})
    page = fetch_page(PAGE_URL, fake)
    assert page.available is True
    assert page.published_at == ""


def test_fetch_page_plain_text_with_meta_in_body():
    # text/plain: the body happens to look like HTML but must NOT be parsed for a date
    body = b'<meta property="article:published_time" content="2026-11-08">'
    fake = FakeFetcher({PAGE_URL: ok(body, content_type="text/plain")})
    page = fetch_page(PAGE_URL, fake)
    assert page.available is True
    assert page.published_at == ""


def test_fetch_page_404_no_published_at():
    fake = FakeFetcher({PAGE_URL: FetchResponse(url=PAGE_URL, status=404, content_type="text/html", body=b"MOCK")})
    page = fetch_page(PAGE_URL, fake)
    assert page.available is False
    assert page.published_at == ""


def test_fetch_page_missing_url_no_published_at():
    fake = FakeFetcher({})
    page = fetch_page(PAGE_URL, fake)
    assert page.available is False
    assert page.published_at == ""


# ---------------------------------------------------------------------------
# Criterion: FetchedPage default published_at
# ---------------------------------------------------------------------------

def test_fetched_page_default_published_at():
    page = FetchedPage(requested_url="https://news.example/a", available=False)
    assert page.published_at == ""


# ---------------------------------------------------------------------------
# Criterion: page_date.py source does not contain forbidden strings
# ---------------------------------------------------------------------------

def test_page_date_py_no_forbidden_strings():
    page_date_py = Path(__file__).resolve().parent.parent / "app" / "page_date.py"
    source = page_date_py.read_text(encoding="utf-8")
    forbidden = [
        "httpx",
        "socket",
        "urllib.request",
        "http.client",
        "print(",
        "logging",
    ]
    for token in forbidden:
        assert token not in source, f"page_date.py must not contain: {token!r}"
