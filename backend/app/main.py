# NOTE: The default app (no checker) serves the MOCK example from contracts/annotation.example.json.
# An app built with a checker (create_app(..., checker=...)) runs the real pipeline.

from __future__ import annotations

import json
import logging
import os
import threading
from pathlib import Path
from typing import Callable, Mapping, Optional

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from app.fetch import Fetcher
from app.groq_provider import provider_from_env
from app.http_fetcher import HttpFetcher
from app.openalex import http_json_get
from app.pipeline import run_check
from app.provider import Provider, ProviderError
from app.study_text import StudyReader, openalex_study_reader
from app.results import ResultStore
from app.schemas import (
    Annotation,
    ApiStatus,
    CheckAccepted,
    CheckRequest,
    DOI_LINK_PREFIX,
    SourceSearchRequest,
    SourceSearchResponse,
)
from app.source_search import OpenAlexSearcher, search_sources
from app.source_url import is_http_url
from app.store import JobStore

STATUS_COMPLETE = "complete"
STATUS_RUNNING = "running"
STATUS_FAILED = "failed"
SOURCE_URL_ERROR = "source_url must be an http(s) URL"
SEARCH_PICK_URL_ERROR = "source_origin search_pick needs a source_url that starts with https://doi.org/"
RESULT_EXPIRED_ERROR = "check result expired"
CHECK_FAILED_ERROR = "check failed"
CHECK_FAILED_LOG = "check failed"
LOOPBACK_SETTING = "FETCH_ALLOW_LOOPBACK"
BACKGROUND_SETTING = "CHECKS_IN_BACKGROUND"
STAGE_QUEUED = "queued"

logger = logging.getLogger("app.checks")
SOURCE_SEARCH_FAILED_LOG = "source search: openalex error"
sources_logger = logging.getLogger("app.sources")

# Checker signature: (check_id, post_text, source_url) -> Annotation
# A checker may also accept on_stage (background path) and the keyword source_origin,
# which it receives only when the request includes that field.
Checker = Callable[[str, str, Optional[str]], Annotation]
# Source searcher signature: post_text -> SourceSearchResponse
SourceSearcher = Callable[[str], SourceSearchResponse]

_CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "annotation.example.json"
_SEARCH_CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "source_search_response.example.json"


def _load_mock_annotation() -> Annotation:
    """Load and validate the MOCK example from the frozen contract file."""
    raw = json.loads(_CONTRACT_PATH.read_text(encoding="utf-8"))
    return Annotation.model_validate(raw)


def _load_mock_search_response() -> SourceSearchResponse:
    """Load and validate the MOCK source search example from the frozen contract file."""
    raw = json.loads(_SEARCH_CONTRACT_PATH.read_text(encoding="utf-8"))
    return SourceSearchResponse.model_validate(raw)


def pipeline_checker(
    provider: Provider,
    fetcher: Fetcher,
    study_reader: Optional[StudyReader] = None,
) -> Checker:
    """Return a Checker that calls run_check with the given provider and fetcher."""
    _reader = study_reader if study_reader is not None else openalex_study_reader(http_json_get, None)

    def _checker(check_id: str, post_text: str, source_url: Optional[str],
                 on_stage: Optional[Callable[[str], None]] = None,
                 source_origin: Optional[str] = None) -> Annotation:
        return run_check(check_id, post_text, source_url, provider, fetcher, on_stage,
                         source_origin=source_origin, study_reader=_reader)

    return _checker


def background_checks(env: Mapping[str, str]) -> bool:
    """Return True only when CHECKS_IN_BACKGROUND is exactly the string "1"."""
    return env.get(BACKGROUND_SETTING) == "1"


def loopback_allowed(env: Mapping[str, str]) -> bool:
    """Return True only when FETCH_ALLOW_LOOPBACK is exactly the string "1"."""
    return env.get(LOOPBACK_SETTING) == "1"


def create_app(
    store: Optional[JobStore] = None,
    results: Optional[ResultStore] = None,
    checker: Optional[Checker] = None,
    background: bool = False,
    source_searcher: Optional[SourceSearcher] = None,
) -> FastAPI:
    """Build and return a new FastAPI app instance.

    With ``background=True`` (and a checker) a check runs in a thread: ``POST /checks``
    answers at once with status ``running``, and ``GET /checks/{id}`` answers
    ``{"status": "running", "stage": ...}`` until the check is complete or has failed.
    The stage is a fixed name; it never holds post text.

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
    source_searcher:
        When None, POST /sources/search returns the MOCK example (X-Mock-Data: true).
        When given, calls source_searcher(post_text) and returns its result.
    """
    if store is None:
        store = JobStore()
    if results is None:
        results = ResultStore()

    _app = FastAPI(title="Inline Evidence Highlights API")
    stages: dict[str, str] = {}
    stages_lock = threading.Lock()

    def _set_stage(check_id: str, stage: str) -> None:
        with stages_lock:
            stages[check_id] = stage

    def _run_in_background(check_id: str, post_text: str, source_url: Optional[str],
                           source_origin: Optional[str] = None) -> None:
        """Run one check in a thread. The post text lives only in this call."""
        origin = {} if source_origin is None else {"source_origin": source_origin}
        try:
            annotation = checker(check_id, post_text, source_url, lambda name: _set_stage(check_id, name), **origin)  # type: ignore[call-arg]
        except ProviderError as exc:
            store.set_status(check_id, STATUS_FAILED)
            status = exc.status_code if isinstance(exc.status_code, int) and not isinstance(exc.status_code, bool) else None
            if status is not None:
                logger.warning("%s: %s status=%d", CHECK_FAILED_LOG, type(exc).__name__, status)
            else:
                logger.warning("%s: %s", CHECK_FAILED_LOG, type(exc).__name__)
        except Exception as exc:
            store.set_status(check_id, STATUS_FAILED)
            logger.warning("%s: %s", CHECK_FAILED_LOG, type(exc).__name__)
        else:
            try:
                results.put(check_id, annotation)
                store.set_status(check_id, STATUS_COMPLETE)
            except Exception as exc:
                logger.warning("%s: %s", CHECK_FAILED_LOG, type(exc).__name__)
                try:
                    store.set_status(check_id, STATUS_FAILED)
                except Exception:
                    pass
        finally:
            with stages_lock:
                stages.pop(check_id, None)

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

        # Validate source_origin: search_pick requires a doi.org source_url
        if body.source_origin is not None and not (
            isinstance(body.source_url, str) and body.source_url.startswith(DOI_LINK_PREFIX)
        ):
            return JSONResponse(
                status_code=422,
                content={"detail": SEARCH_PICK_URL_ERROR},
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

        origin = {} if body.source_origin is None else {"source_origin": body.source_origin}

        if background:
            _set_stage(record.check_id, STAGE_QUEUED)
            threading.Thread(
                target=_run_in_background,
                args=(record.check_id, body.post_text, body.source_url, body.source_origin),
                daemon=True,
            ).start()
            accepted = CheckAccepted(check_id=record.check_id, status=STATUS_RUNNING)
            return JSONResponse(status_code=202, content=accepted.model_dump())

        _failed_provider = False
        _failed_other = False
        _annotation: Optional[Annotation] = None
        _exc_class: Optional[str] = None
        _exc_status: Optional[int] = None

        try:
            _annotation = checker(record.check_id, body.post_text, body.source_url, **origin)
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

        if checker is not None and record.status == STATUS_RUNNING:
            with stages_lock:
                stage = stages.get(check_id, STAGE_QUEUED)
            return JSONResponse(
                status_code=200,
                content={"check_id": check_id, "status": STATUS_RUNNING, "stage": stage},
            )

        annotation = results.get(check_id)
        if annotation is None:
            return JSONResponse(status_code=410, content={"detail": RESULT_EXPIRED_ERROR})

        body = annotation.model_dump(by_alias=True, exclude_none=True)
        if checker is None:
            return JSONResponse(status_code=200, content=body, headers={"X-Mock-Data": "true"})
        return JSONResponse(status_code=200, content=body)

    @_app.post("/sources/search", status_code=200, response_model=SourceSearchResponse)
    def find_sources(body: SourceSearchRequest) -> JSONResponse:
        """Return source candidates for the given post text.

        No searcher: returns the MOCK example with X-Mock-Data: true.
        With a searcher: calls source_searcher(post_text) and returns its result.
        On failure: returns status 200 with an error entry in apis.
        D-006: post_text is never stored, logged, printed or returned.
        """
        if source_searcher is None:
            return JSONResponse(
                status_code=200,
                content=_load_mock_search_response().model_dump(),
                headers={"X-Mock-Data": "true"},
            )

        try:
            result = source_searcher(body.post_text)
            response = SourceSearchResponse.model_validate(result)
        except Exception:
            sources_logger.warning(SOURCE_SEARCH_FAILED_LOG)
            return JSONResponse(
                status_code=200,
                content=SourceSearchResponse(
                    query="",
                    candidates=[],
                    apis=[ApiStatus(name="openalex", status="error")],
                ).model_dump(),
            )
        return JSONResponse(status_code=200, content=response.model_dump())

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

    ``OPENALEX_API_KEY`` is optional; without it, OpenAlex allows fewer searches a day.
    """
    if env is None:
        env = os.environ
    provider = provider_from_env(env)
    fetcher = HttpFetcher(allow_loopback=loopback_allowed(env))
    openalex_key = (env.get("OPENALEX_API_KEY") or "").strip() or None
    searcher = OpenAlexSearcher(get_json=http_json_get, api_key=openalex_key)
    return create_app(
        checker=pipeline_checker(provider, fetcher, study_reader=openalex_study_reader(http_json_get, openalex_key)),
        background=background_checks(env),
        source_searcher=lambda post_text: search_sources(post_text, provider, searcher),
    )


app = create_app()
