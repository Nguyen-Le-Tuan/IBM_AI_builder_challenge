"""HttpFetcher: the real HTTP fetcher with SSRF protection (team decision D-017).

Standard library, httpx, and app modules only. No new dependencies.
No print, no logging, no file I/O, no caching.
"""

from __future__ import annotations

import ipaddress
import socket
from typing import Callable, Mapping, Optional
from urllib.parse import urljoin, urlsplit

import httpx

from app.fetch import FetchError, FetchResponse, Fetcher
from app.source_url import is_http_url

MAX_REDIRECTS = 5
REDIRECT_STATUSES = (301, 302, 303, 307, 308)


def address_allowed(address: str, allow_loopback: bool = False) -> bool:
    """Return True if the backend may connect to this IP address.

    Rules:
    1. Strip zone suffix (part after first '%').
    2. Parse with ipaddress.ip_address; False if ValueError.
    3. Unwrap IPv4-mapped IPv6 addresses.
    4. Loopback: return allow_loopback.
    5. Otherwise: is_global and not is_multicast.
    """
    # Step 1: strip zone suffix (defensive)
    address = address.split("%", 1)[0]

    # Step 2: parse
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False

    # Step 3: unwrap IPv4-mapped IPv6 (defensive)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped

    # Step 4: loopback
    if ip.is_loopback:
        return allow_loopback

    # Step 5: global and not multicast
    return ip.is_global and not ip.is_multicast


def system_resolver(host: str) -> list[str]:
    """Return every IP address the system resolves for host, sorted."""
    return sorted({info[4][0] for info in socket.getaddrinfo(host, None)})


class HttpFetcher:
    """Real Fetcher implementation over HTTP/HTTPS with SSRF protection."""

    def __init__(
        self,
        transport: Optional[httpx.BaseTransport] = None,
        resolver: Optional[Callable[[str], list[str]]] = None,
        allow_loopback: bool = False,
    ) -> None:
        self._transport = transport
        self._resolver = resolver if resolver is not None else system_resolver
        self._allow_loopback = allow_loopback

    def _check_host(self, url: str) -> None:
        """Check all addresses for the host in url; raise FetchError if refused."""
        host = urlsplit(url).hostname
        if not host:
            raise FetchError("address not allowed") from None

        # Determine addresses
        try:
            ipaddress.ip_address(host)
            addresses = [host]
        except ValueError:
            # It's a hostname; resolve it
            try:
                addresses = self._resolver(host)
            except (OSError, UnicodeError):
                raise FetchError("host could not be resolved") from None

        if not addresses:
            raise FetchError("address not allowed") from None

        for addr in addresses:
            if not address_allowed(addr, self._allow_loopback):
                raise FetchError("address not allowed") from None

    def get(
        self,
        url: str,
        headers: Mapping[str, str],
        timeout: float,
        max_bytes: int,
    ) -> FetchResponse:
        """Fetch url, following redirects, with host checks on every hop."""
        # Step 1: validate scheme
        if not is_http_url(url):
            raise FetchError("address not allowed") from None

        current = url
        for _round in range(MAX_REDIRECTS + 1):
            # Host check before each request
            self._check_host(current)

            # Make one request
            try:
                with httpx.Client(
                    transport=self._transport,
                    follow_redirects=False,
                    trust_env=False,
                    timeout=timeout,
                ) as client:
                    with client.stream("GET", current, headers=dict(headers)) as response:
                        status = response.status_code

                        # Redirect?
                        if status in REDIRECT_STATUSES:
                            location = response.headers.get("location")
                            if location is not None:
                                try:
                                    target = urljoin(current, location.strip())
                                except ValueError:
                                    raise FetchError("request failed") from None
                                if not is_http_url(target):
                                    return FetchResponse(
                                        url=target,
                                        status=status,
                                        content_type="",
                                        body=b"",
                                    )
                                current = target
                                continue
                            # 3xx without Location: treat as final response
                        # Final response: read body up to max_bytes + 1
                        buf = bytearray()
                        for chunk in response.iter_bytes():
                            buf.extend(chunk)
                            if len(buf) > max_bytes:
                                break
                        content_type = response.headers.get("content-type", "")
                        return FetchResponse(
                            url=current,
                            status=status,
                            content_type=content_type,
                            body=bytes(buf[: max_bytes + 1]),
                        )
            except FetchError:
                raise
            except (
                httpx.HTTPError,
                httpx.InvalidURL,
                ValueError,
                UnicodeError,
            ):
                raise FetchError("request failed") from None

        # Exhausted all rounds on redirects
        raise FetchError("too many redirects") from None


