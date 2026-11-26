"""Reads a page's publication date from its HTML; fetches nothing."""

import re
from html.parser import HTMLParser
from typing import Optional

MAX_DATE_CHARS = 64
_DATE_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
META_PROPERTY = "article:published_time"


def _is_date_value(value: Optional[str]) -> bool:
    """Return True if value is a non-None stripped string that starts with YYYY-MM-DD and is at most MAX_DATE_CHARS."""
    if value is None:
        return False
    v = value.strip()
    return len(v) <= MAX_DATE_CHARS and _DATE_RE.match(v) is not None


class _DateParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._meta_candidate: Optional[str] = None
        self._time_candidate: Optional[str] = None

    def handle_starttag(self, tag: str, attrs: list) -> None:
        attr_dict = {k.lower(): v for k, v in attrs}

        if tag.lower() == "meta" and self._meta_candidate is None:
            prop = attr_dict.get("property")
            if prop is not None and prop.strip().lower() == META_PROPERTY:
                content = attr_dict.get("content")
                if _is_date_value(content):
                    self._meta_candidate = content.strip()

        elif tag.lower() == "time" and self._time_candidate is None:
            dt = attr_dict.get("datetime")
            if _is_date_value(dt):
                self._time_candidate = dt.strip()


def find_published_at(html: str) -> str:
    """Find the publication date in the HTML string.

    Returns the date value from <meta property="article:published_time">
    if present, else from the first <time datetime="..."> with a valid date,
    else an empty string.
    """
    result = ""
    try:
        parser = _DateParser()
        parser.feed(html)
        parser.close()
        if parser._meta_candidate is not None:
            result = parser._meta_candidate
        elif parser._time_candidate is not None:
            result = parser._time_candidate
    except Exception:
        pass
    return result
