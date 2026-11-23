# NOTE: All data served by this module is MOCK data (see contracts/annotation.example.json).
# Results are kept only in process memory and never written to any file or external store.
# Team decision D-022 (a): results live in process memory only, expiring after RESULT_TTL_SECONDS.

import threading
import time
from typing import Callable, Optional

from app.schemas import Annotation

RESULT_TTL_SECONDS: float = 15 * 60


class ResultStore:
    """In-memory store for check results with time-based expiry.

    Each entry lives for ``ttl_seconds`` after the ``put`` call.
    Expired entries are removed eagerly at the start of every method.
    No data is ever written to a file or external store (D-022 (a)).
    """

    def __init__(
        self,
        ttl_seconds: float = RESULT_TTL_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._ttl = ttl_seconds
        self._clock = clock
        # Maps check_id -> (expires_at, annotation)
        self._entries: dict[str, tuple[float, Annotation]] = {}
        self._lock = threading.Lock()

    def _remove_expired(self) -> None:
        """Remove all expired entries. Caller must hold _lock."""
        now = self._clock()
        expired = [k for k, (expires_at, _) in self._entries.items() if now >= expires_at]
        for k in expired:
            del self._entries[k]

    def put(self, check_id: str, annotation: Annotation) -> None:
        """Store a deep copy of *annotation* under *check_id*, expiring after ttl_seconds.

        A second call with the same *check_id* replaces the entry and resets its expiry.
        """
        with self._lock:
            self._remove_expired()
            expires_at = self._clock() + self._ttl
            copy = annotation.model_copy(deep=True)
            self._entries[check_id] = (expires_at, copy)

    def get(self, check_id: str) -> Optional[Annotation]:
        """Return a deep copy of the stored annotation, or None if absent or expired."""
        with self._lock:
            self._remove_expired()
            entry = self._entries.get(check_id)
        if entry is None:
            return None
        _, annotation = entry
        return annotation.model_copy(deep=True)

    def __len__(self) -> int:
        """Return the number of non-expired entries."""
        with self._lock:
            self._remove_expired()
            return len(self._entries)
