"""URL validation for the source_url field (team decision D-006).

Standard library only — no network, no DNS, no external dependencies.
"""

import urllib.parse

MAX_SOURCE_URL_LENGTH = 2048


def is_http_url(value: object) -> bool:
    """Return True only when value is a safe http(s) URL, False otherwise.

    Rules (all must hold):
    1. value is a str, 1 <= len(value) <= MAX_SOURCE_URL_LENGTH.
    2. No character is whitespace, a control character (ord < 0x20), DEL
       (0x7F), or a lone surrogate (which cannot be encoded as UTF-8).
    3. urllib.parse.urlsplit succeeds; scheme is "http" or "https";
       hostname is a non-empty string.
    4. No username or password in the URL.

    The function never raises.
    """
    try:
        if not isinstance(value, str):
            return False
        if not (1 <= len(value) <= MAX_SOURCE_URL_LENGTH):
            return False
        # Rule 2: no whitespace, no control characters, no lone surrogates
        for ch in value:
            if ch.isspace():
                return False
            o = ord(ch)
            if o < 0x20 or o == 0x7F:
                return False
        # Lone surrogates cannot be encoded as UTF-8 (needed for SQLite)
        value.encode("utf-8")
        # Rule 3: parse and check scheme + hostname
        parts = urllib.parse.urlsplit(value)
        if parts.scheme.lower() not in ("http", "https"):
            return False
        if not parts.hostname:
            return False
        # Rule 4: no credentials
        if parts.username is not None or parts.password is not None:
            return False
        return True
    except Exception:
        return False
