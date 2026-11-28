"""Fetch a source page behind an interface (team decision D-017).

Standard library and pydantic only. No network calls here.
No print, no logging, no file I/O, no caching.
"""

from __future__ import annotations

import hashlib
import re
from html.parser import HTMLParser
from typing import Mapping, Optional, Union
from urllib.parse import urljoin

from pydantic import BaseModel
from typing import runtime_checkable, Protocol

from app.source_url import is_http_url
from app.page_date import find_published_at

MAX_PAGE_BYTES = 2_000_000
FETCH_TIMEOUT_SECONDS = 10.0
USER_AGENT = "InlineEvidenceHighlights/0.1 (student research prototype)"
ACCEPTED_TYPES = ("text/html", "text/plain")


class FetchError(Exception):
    """The fetcher got no response."""


class FetchResponse(BaseModel):
    model_config = {"extra": "forbid"}

    url: str            # the final address, after any redirect
    status: int
    content_type: str
    body: bytes


@runtime_checkable
class Fetcher(Protocol):
    def get(self, url: str, headers: Mapping[str, str], timeout: float, max_bytes: int) -> FetchResponse: ...


class FakeFetcher:
    def __init__(self, pages: Mapping[str, Union[FetchResponse, FetchError]]) -> None:
        self._pages = dict(pages)
        self.calls: list[tuple[str, dict, float, int]] = []

    def get(self, url: str, headers: Mapping[str, str], timeout: float, max_bytes: int) -> FetchResponse:
        self.calls.append((url, dict(headers), timeout, max_bytes))
        if url not in self._pages:
            raise FetchError("fake fetcher has no page for this address")
        result = self._pages[url]
        if isinstance(result, FetchError):
            raise result
        return result


class Link(BaseModel):
    model_config = {"extra": "forbid"}

    url: str
    anchor_text: str


class FetchedPage(BaseModel):
    model_config = {"extra": "forbid"}

    requested_url: str
    final_url: Optional[str] = None
    available: bool
    reason: Optional[str] = None
    title: Optional[str] = None
    published_at: str = ""
    text: str = ""
    links: list[Link] = []
    sha256: Optional[str] = None


# Elements whose start or end tag ends the current paragraph
_BLOCK_ELEMENTS = frozenset([
    "p", "div", "section", "article", "header", "footer", "main", "aside",
    "nav", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ul", "ol", "table",
    "tr", "td", "th", "blockquote", "pre", "figure", "figcaption", "br", "hr",
])

# Elements whose text content is skipped entirely
_SKIP_ELEMENTS = frozenset(["script", "style", "noscript", "template", "svg"])


class _PageParser(HTMLParser):
    def __init__(self, base_url: str) -> None:
        super().__init__(convert_charrefs=True)
        self._base_url = base_url

        self._title: Optional[str] = None
        self._title_seen = False   # True once the first <title> has been closed
        self._in_title = False
        self._title_buf: list[str] = []

        # Stack counting depth inside skip elements
        self._skip_depth = 0
        # Stack of skip-element names to handle nesting
        self._skip_stack: list[str] = []

        # Current paragraph buffer
        self._para_buf: list[str] = []
        # Finished paragraphs
        self._paragraphs: list[str] = []

        # Current anchor tracking for links
        self._in_anchor = False
        self._anchor_href: Optional[str] = None
        self._anchor_text_buf: list[str] = []

        # Links: url -> Link (keeps first occurrence)
        self._links_seen: dict[str, Link] = {}
        self._links_order: list[str] = []

    def _flush_para(self) -> None:
        raw = "".join(self._para_buf)
        collapsed = re.sub(r"\s+", " ", raw).strip()
        if collapsed:
            self._paragraphs.append(collapsed)
        self._para_buf = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]) -> None:
        tag_lower = tag.lower()

        # Handle skip element entry
        if tag_lower in _SKIP_ELEMENTS:
            self._skip_stack.append(tag_lower)
            self._skip_depth += 1
            return

        if self._skip_depth > 0:
            return

        # Handle title: set _in_title for every <title> so its data is never
        # written to paragraphs or anchor text; only the first collects to
        # _title_buf (later ones are dropped by handle_data).
        if tag_lower == "title":
            self._in_title = True
            if not self._title_seen:
                self._title_buf = []
            return

        # Handle anchor
        if tag_lower == "a":
            attr_dict = {k.lower(): v for k, v in attrs}
            href = attr_dict.get("href")
            if href is not None:
                self._in_anchor = True
                self._anchor_href = href.strip()
                self._anchor_text_buf = []

        # Handle block elements (including br/hr which are void)
        if tag_lower in _BLOCK_ELEMENTS:
            self._flush_para()

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()

        # Handle skip element exit
        if tag_lower in _SKIP_ELEMENTS:
            if self._skip_stack and self._skip_stack[-1] == tag_lower:
                self._skip_stack.pop()
                self._skip_depth -= 1
            elif self._skip_depth > 0:
                # Malformed: decrement anyway
                self._skip_depth -= 1
            return

        if self._skip_depth > 0:
            return

        # Handle title end: clear _in_title; only the first title sets the result
        if tag_lower == "title":
            if self._in_title:
                self._in_title = False
                if not self._title_seen:
                    raw = "".join(self._title_buf)
                    collapsed = re.sub(r"\s+", " ", raw).strip()
                    self._title = collapsed if collapsed else None
                    self._title_seen = True
            return

        # Handle anchor end
        if tag_lower == "a" and self._in_anchor:
            if self._anchor_href is not None:
                try:
                    resolved = urljoin(self._base_url, self._anchor_href)
                except ValueError:
                    resolved = None
                if resolved is not None and is_http_url(resolved):
                    anchor_text = re.sub(r"\s+", " ", "".join(self._anchor_text_buf)).strip()
                    if resolved not in self._links_seen:
                        self._links_seen[resolved] = Link(url=resolved, anchor_text=anchor_text)
                        self._links_order.append(resolved)
            self._in_anchor = False
            self._anchor_href = None
            self._anchor_text_buf = []

        # Handle block elements
        if tag_lower in _BLOCK_ELEMENTS:
            self._flush_para()

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return

        if self._in_title:
            # Only accumulate for the first title element
            if not self._title_seen:
                self._title_buf.append(data)
            return

        # Normal text data
        self._para_buf.append(data)

        # Also accumulate anchor text
        if self._in_anchor:
            self._anchor_text_buf.append(data)

    def result(self) -> tuple[Optional[str], str, list[Link]]:
        # If an anchor is still open (never got a closing </a>), record it now
        if self._in_anchor and self._anchor_href is not None:
            try:
                resolved = urljoin(self._base_url, self._anchor_href)
            except ValueError:
                resolved = None
            if resolved is not None and is_http_url(resolved):
                anchor_text = re.sub(r"\s+", " ", "".join(self._anchor_text_buf)).strip()
                if resolved not in self._links_seen:
                    self._links_seen[resolved] = Link(url=resolved, anchor_text=anchor_text)
                    self._links_order.append(resolved)
            self._in_anchor = False
            self._anchor_href = None
            self._anchor_text_buf = []

        # Flush any remaining paragraph
        self._flush_para()
        text = "\n\n".join(self._paragraphs)
        links = [self._links_seen[url] for url in self._links_order]
        return self._title, text, links


def html_to_text(html: str, base_url: str) -> tuple[Optional[str], str, list[Link]]:
    """Parse HTML and return (title, text, links).

    - Skips script/style/noscript/template/svg content.
    - Splits text at block element boundaries.
    - Resolves relative links against base_url.
    """
    parser = _PageParser(base_url)
    parser.feed(html)
    return parser.result()


def fetch_page(url: str, fetcher: Fetcher) -> FetchedPage:
    """Fetch a page via the fetcher interface and return a FetchedPage.

    Exactly one request is made. No second try.
    """

    def _unavailable(reason: str, final_url: Optional[str] = None) -> FetchedPage:
        return FetchedPage(
            requested_url=url,
            final_url=final_url,
            available=False,
            reason=reason,
            title=None,
            text="",
            links=[],
            sha256=None,
        )

    # Step 1: validate URL scheme
    if not is_http_url(url):
        return _unavailable("not_http")

    # Step 2: call the fetcher once
    try:
        response = fetcher.get(
            url,
            {"User-Agent": USER_AGENT, "Accept": "text/html, text/plain"},
            FETCH_TIMEOUT_SECONDS,
            MAX_PAGE_BYTES,
        )
    except FetchError:
        return _unavailable("fetch_failed")

    final_url = response.url

    # Step 3: check the final URL
    if not is_http_url(final_url):
        return _unavailable("not_http", final_url=final_url)

    # Step 4: check status
    if response.status != 200:
        return _unavailable("http_status", final_url=final_url)

    # Step 5: check body size
    if len(response.body) > MAX_PAGE_BYTES:
        return _unavailable("too_large", final_url=final_url)

    # Step 6: parse content type
    ct_parts = response.content_type.split(";")
    media_type = ct_parts[0].strip().lower()
    if media_type not in ACCEPTED_TYPES:
        return _unavailable("unsupported_type", final_url=final_url)

    # Step 7: decode
    charset = "utf-8"
    for part in ct_parts[1:]:
        part = part.strip()
        m = re.match(r"""charset\s*=\s*["']?([^"';]+)["']?""", part, re.IGNORECASE)
        if m:
            charset = m.group(1).strip()
            break
    try:
        decoded = response.body.decode(charset, errors="replace")
    except (LookupError, UnicodeError):
        decoded = response.body.decode("utf-8", errors="replace")

    # Step 8: extract text
    if media_type == "text/html":
        title, text, links = html_to_text(decoded, final_url)
        published_at = find_published_at(decoded)
    else:
        # text/plain
        title = None
        links = []
        text = decoded.replace("\r\n", "\n").strip()
        published_at = ""

    # Step 9: return available page
    sha = hashlib.sha256(response.body).hexdigest()
    return FetchedPage(
        requested_url=url,
        final_url=final_url,
        available=True,
        reason=None,
        title=title,
        published_at=published_at,
        text=text,
        links=links,
        sha256=sha,
    )
