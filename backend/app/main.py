# NOTE: The default app (no checker) serves the MOCK example from contracts/annotation.example.json.
# An app built with a checker (create_app(..., checker=...)) runs the real pipeline.

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Callable, Mapping, Optional

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from app.fetch import Fetcher
from app.groq_provider import provider_from_env
from app.http_fetcher import HttpFetcher
from app.pipeline import run_check
from app.provider import Provider, ProviderError
from app.results import ResultStore
from app.schemas import Annotation, CheckAccepted, CheckRequest
from app.source_url import is_http_url
from app.store import JobStore

STATUS_COMPLETE = "complete"
STATUS_RUNNING = "running"
STATUS_FAILED = "failed"
SOURCE_URL_ERROR = "source_url must be an http(s) URL"
RESULT_EXPIRED_ERROR = "check result expired"
CHECK_FAILED_ERROR = "check failed"
CHECK_FAILED_LOG = "check failed"
LOOPBACK_SETTING = "FETCH_ALLOW_LOOPBACK"

logger = logging.getLogger("app.checks")

# Checker signature: (check_id, post_text, source_url) -> Annotation
Checker = Callable[[str, str, Optional[str]], Annotation]

_CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "annotation.example.json"


def _load_mock_annotation() -> Annotation:
    """Load and validate the MOCK example from the frozen contract file."""
    raw = json.loads(_CONTRACT_PATH.read_text(encoding="utf-8"))
    return Annotation.model_validate(raw)


def pipeline_checker(provider: Provider, fetcher: Fetcher) -> Checker:
    """Return a Checker that calls run_check with the given provider and fetcher."""

    def _checker(check_id: str, post_text: str, source_url: Optional[str]) -> Annotation:
        return run_check(check_id, post_text, source_url, provider, fetcher)

    return _checker


def loopback_allowed(env: Mapping[str, str]) -> bool:
    """Return True only when FETCH_ALLOW_LOOPBACK is exactly the string "1"."""
    return env.get(LOOPBACK_SETTING) == "1"


def create_app(
    store: Optional[JobStore] = None,
    results: Optional[ResultStore] = None,
    checker: Optional[Checker] = None,
) -> FastAPI:
    """Build and return a new FastAPI app instance.

    Parameters
    ----------
    store:
        The JobStore to use. When None, a new in-memory JobStore() is created.
        Each call returns an independent app; no store is shared through a
        module-level variable.
    results:
        The ResultStore to use. When None, a new ResultStore() is created.
        Each call returns an independent app; no results store is shared through
        a module-level variable.
    checker:
        When None, the default app serves the MOCK example (X-Mock-Data: true on
        every response). When given, an app with a checker runs the pipeline and
        serves real results (no X-Mock-Data header).
    """
    if store is None:
        store = JobStore()
    if results is None:
        results = ResultStore()

    _app = FastAPI(title="Inline Evidence Highlights API")

    @_app.post("/checks", status_code=202, response_model=CheckAccepted)
    def create_check(body: CheckRequest) -> JSONResponse:
        """Accept a check request.

        Default app (no checker): returns the MOCK accepted response.
        App with a checker: runs the pipeline and returns the real result.
        D-006: post_text is never stored, logged, printed or returned.
        """
        # Validate source_url when provided
        if body.source_url is not None and not is_http_url(body.source_url):
            return JSONResponse(
                status_code=422,
                content={"detail": SOURCE_URL_ERROR},
            )

        if checker is None:
            # Default MOCK path — unchanged behaviour
            record = store.create(body.post_text, body.source_url, STATUS_COMPLETE)
            annotation = _load_mock_annotation().model_copy(update={"check_id": record.check_id})
            results.put(record.check_id, annotation)
            accepted = CheckAccepted(check_id=record.check_id, status=record.status)
            return JSONResponse(
                status_code=202,
                content=accepted.model_dump(),
                headers={"X-Mock-Data": "true"},
            )

        # Pipeline path
        record = store.create(body.post_text, body.source_url, STATUS_RUNNING)

        _failed_provider = False
        _failed_other = False
        _annotation: Optional[Annotation] = None
        _exc_class: Optional[str] = None
        _exc_status: Optional[int] = None

        try:
            _annotation = checker(record.check_id, body.post_text, body.source_url)
        except ProviderError as exc:
            _failed_provider = True
            _exc_class = type(exc).__name__
            _exc_status = exc.status_code if isinstance(exc.status_code, int) and not isinstance(exc.status_code, bool) else None
        except Exception as exc:
            _failed_other = True
            _exc_class = type(exc).__name__

        if _failed_provider or _failed_other:
            store.set_status(record.check_id, STATUS_FAILED)
            status_code = 502 if _failed_provider else 500
            if _exc_status is not None:
                logger.warning("%s: %s status=%d", CHECK_FAILED_LOG, _exc_class, _exc_status)
            else:
                logger.warning("%s: %s", CHECK_FAILED_LOG, _exc_class)
            return JSONResponse(
                status_code=status_code,
                content={"detail": CHECK_FAILED_ERROR},
            )

        results.put(record.check_id, _annotation)
        store.set_status(record.check_id, STATUS_COMPLETE)
        accepted = CheckAccepted(check_id=record.check_id, status=STATUS_COMPLETE)
        return JSONResponse(
            status_code=202,
            content=accepted.model_dump(),
        )

    @_app.get("/checks/{check_id}")
    def get_check(check_id: str) -> JSONResponse:
        """Return the annotation for check_id.

        Default app (no checker): returns the MOCK annotation.
        App with a checker: returns the real stored result.
        Returns 404 when the id is unknown, 410 when the result has expired.
        """
        record = store.get(check_id)
        if record is None:
            return JSONResponse(status_code=404, content={"detail": "check not found"})

        if checker is not None and record.status == STATUS_FAILED:
            return JSONResponse(status_code=502, content={"detail": CHECK_FAILED_ERROR})

        annotation = results.get(check_id)
        if annotation is None:
            return JSONResponse(status_code=410, content={"detail": RESULT_EXPIRED_ERROR})

        body = annotation.model_dump(by_alias=True, exclude_none=True)
        if checker is None:
            return JSONResponse(status_code=200, content=body, headers={"X-Mock-Data": "true"})
        return JSONResponse(status_code=200, content=body)

    return _app


def create_app_from_env(env: Optional[Mapping[str, str]] = None) -> FastAPI:
    """Build a FastAPI app wired to the real provider and fetcher from the environment.

    When *env* is None, ``os.environ`` is used.

    A ``ProviderError`` is raised if the provider is not configured — the server
    must not start without a valid provider.

    Start the real server from the repo root::

        cd backend && set -a && . ./.env && set +a && \\
        .venv/bin/python -m uvicorn --factory app.main:create_app_from_env \\
            --host 127.0.0.1 --port 8000

    ``FETCH_ALLOW_LOOPBACK=1`` is for the local fixture sources on
    ``127.0.0.1:8200`` only and must never be set in a deployment.

    Until the provider's data terms are read, only ``MOCK``, development and our
    own fixture posts may be checked through this server (team decision D-016 (d)).
    """
    if env is None:
        env = os.environ
    provider = provider_from_env(env)
    fetcher = HttpFetcher(allow_loopback=loopback_allowed(env))
    return create_app(checker=pipeline_checker(provider, fetcher))


app = create_app()
