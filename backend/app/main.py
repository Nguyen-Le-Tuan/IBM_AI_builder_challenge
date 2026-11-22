# NOTE: All data served by this module is MOCK data. The post, article, study,
# URLs and quotes are fictional. See contracts/annotation.example.json.

import json
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from app.schemas import Annotation, CheckAccepted, CheckRequest

app = FastAPI(title="Inline Evidence Highlights API")

_CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "annotation.example.json"


def _load_mock_annotation() -> Annotation:
    """Load and validate the MOCK example from the frozen contract file."""
    raw = json.loads(_CONTRACT_PATH.read_text(encoding="utf-8"))
    return Annotation.model_validate(raw)


@app.post("/checks", status_code=202, response_model=CheckAccepted)
def create_check(body: CheckRequest) -> JSONResponse:
    """Accept a check request and return the MOCK accepted response.

    D-006: post_text is never stored, logged, printed or returned.
    """
    annotation = _load_mock_annotation()
    accepted = CheckAccepted(check_id=annotation.check_id, status=annotation.status)
    return JSONResponse(
        status_code=202,
        content=accepted.model_dump(),
        headers={"X-Mock-Data": "true"},
    )


@app.get("/checks/{check_id}")
def get_check(check_id: str) -> JSONResponse:
    """Return the MOCK annotation when check_id matches; 404 otherwise."""
    annotation = _load_mock_annotation()
    if check_id != annotation.check_id:
        return JSONResponse(status_code=404, content={"detail": "check not found"})
    body = annotation.model_dump(by_alias=True, exclude_none=True)
    return JSONResponse(status_code=200, content=body, headers={"X-Mock-Data": "true"})
