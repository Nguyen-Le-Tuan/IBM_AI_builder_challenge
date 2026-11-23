# NOTE: All data served by this module is MOCK data. The post, article, study,
# URLs and quotes are fictional. See contracts/annotation.example.json.

import json
from pathlib import Path
from typing import Optional

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from app.schemas import Annotation, CheckAccepted, CheckRequest
from app.source_url import is_http_url
from app.store import JobStore

STATUS_COMPLETE = "complete"
SOURCE_URL_ERROR = "source_url must be an http(s) URL"

_CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "annotation.example.json"


def _load_mock_annotation() -> Annotation:
    """Load and validate the MOCK example from the frozen contract file."""
    raw = json.loads(_CONTRACT_PATH.read_text(encoding="utf-8"))
    return Annotation.model_validate(raw)


def create_app(store: Optional[JobStore] = None) -> FastAPI:
    """Build and return a new FastAPI app instance.

    Parameters
    ----------
    store:
        The JobStore to use. When None, a new in-memory JobStore() is created.
        Each call returns an independent app; no store is shared through a
        module-level variable.
    """
    if store is None:
        store = JobStore()

    _app = FastAPI(title="Inline Evidence Highlights API")

    @_app.post("/checks", status_code=202, response_model=CheckAccepted)
    def create_check(body: CheckRequest) -> JSONResponse:
        """Accept a check request and return the MOCK accepted response.

        D-006: post_text is never stored, logged, printed or returned.
        """
        # Validate source_url when provided
        if body.source_url is not None and not is_http_url(body.source_url):
            return JSONResponse(
                status_code=422,
                content={"detail": SOURCE_URL_ERROR},
            )
        record = store.create(body.post_text, body.source_url, STATUS_COMPLETE)
        accepted = CheckAccepted(check_id=record.check_id, status=record.status)
        return JSONResponse(
            status_code=202,
            content=accepted.model_dump(),
            headers={"X-Mock-Data": "true"},
        )

    @_app.get("/checks/{check_id}")
    def get_check(check_id: str) -> JSONResponse:
        """Return the MOCK annotation when check_id is known; 404 otherwise."""
        record = store.get(check_id)
        if record is None:
            return JSONResponse(status_code=404, content={"detail": "check not found"})
        annotation = _load_mock_annotation()
        body = annotation.model_dump(by_alias=True, exclude_none=True)
        body["check_id"] = record.check_id
        return JSONResponse(status_code=200, content=body, headers={"X-Mock-Data": "true"})

    return _app


app = create_app()
