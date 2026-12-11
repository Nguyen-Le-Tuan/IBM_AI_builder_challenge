"""OpenAlex transport: one GET that never raises, and the request headers.

Standard library, httpx and app.fetch only. No logging, no print.
"""

from __future__ import annotations

import json
from typing import Any, Callable, Mapping, Optional

import httpx

from app.fetch import USER_AGENT

OPENALEX_API = "https://api.openalex.org"
MAX_JSON_BYTES = 2_000_000

# (url, headers, timeout_seconds) -> (status, data)
JsonGet = Callable[[str, Mapping[str, str], float], tuple[int, Any]]


def http_json_get(url: str, headers: Mapping[str, str], timeout: float) -> tuple[int, Any]:
    """One GET to the OpenAlex API. Never raises; a failure returns a tuple."""
    # 1. URL check first — before any httpx call
    if not isinstance(url, str) or not url.startswith(OPENALEX_API + "/"):
        return (-1, None)

    try:
        with httpx.Client(follow_redirects=False, trust_env=False, timeout=timeout) as client:
            with client.stream("GET", url, headers=dict(headers)) as response:
                status = response.status_code

                # 3. Non-200 status: return as-is (no body)
                if status != 200:
                    return (status, None)

                # 4. Read the body, counting bytes
                buf = bytearray()
                for chunk in response.iter_bytes():
                    buf.extend(chunk)
                    if len(buf) > MAX_JSON_BYTES:
                        return (-1, None)

                # 5. Parse JSON
                try:
                    data = json.loads(buf)
                except (ValueError, RecursionError):
                    return (-1, None)

                return (200, data)

    except httpx.TimeoutException:
        return (0, None)
    except (httpx.HTTPError, httpx.InvalidURL, ValueError, UnicodeError):
        return (-1, None)


def openalex_headers(api_key: Optional[str]) -> dict[str, str]:
    """Return request headers. Adds Authorization only when api_key is non-empty."""
    h: dict[str, str] = {"User-Agent": USER_AGENT}
    if api_key:
        h["Authorization"] = "Bearer " + api_key
    return h
