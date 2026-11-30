"""Provider interface, deterministic fake, and complete_json helper.

Standard library and pydantic only. No network, no environment variables,
no logging, no randomness.

Data-handling note (D-006): exception messages are fixed strings that never
contain request text or model answer text. Errors from parsing/validation are
raised outside their except blocks so __cause__ and __context__ are None.
"""

from __future__ import annotations

import json
from typing import Any, Mapping, Optional, Sequence, TypeVar, Union

from pydantic import BaseModel, Field, ValidationError
from typing import Protocol, runtime_checkable

T = TypeVar("T", bound=BaseModel)


class ProviderError(Exception):
    """The provider gave no usable answer."""

    def __init__(self, message: str = "", status_code: Optional[int] = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class ProviderRequest(BaseModel):
    model_config = {"extra": "forbid"}

    task: str = Field(min_length=1)
    system: str
    user: str
    response_schema: Optional[dict[str, Any]] = None


@runtime_checkable
class Provider(Protocol):
    name: str

    def complete(self, request: ProviderRequest) -> str: ...


FakeAnswer = Union[str, ProviderError]


class FakeProvider:
    name = "fake"

    def __init__(
        self, answers: Mapping[str, Union[FakeAnswer, Sequence[FakeAnswer]]]
    ) -> None:
        # Deep-copy the table: copy the dict and each list inside it.
        copied: dict[str, Union[FakeAnswer, list[FakeAnswer]]] = {}
        for key, value in answers.items():
            if isinstance(value, (list, tuple)):
                copied[key] = list(value)
            else:
                copied[key] = value
        self._answers: dict[str, Union[FakeAnswer, list[FakeAnswer]]] = copied
        # Per-task call index (only relevant when the value is a list).
        self._indices: dict[str, int] = {}
        # Every ProviderRequest received, in order.
        self.calls: list[ProviderRequest] = []

    def complete(self, request: ProviderRequest) -> str:
        # Record the request before choosing an answer.
        self.calls.append(request)
        task = request.task

        if task not in self._answers:
            raise ProviderError(f"fake provider has no answer for task '{task}'")

        value = self._answers[task]

        if isinstance(value, (list, tuple)):
            idx = self._indices.get(task, 0)
            if idx >= len(value):
                raise ProviderError(
                    f"fake provider has no answer left for task '{task}'"
                )
            self._indices[task] = idx + 1
            item = value[idx]
        else:
            item = value

        if isinstance(item, ProviderError):
            raise item
        return item  # type: ignore[return-value]


def complete_json(provider: Provider, request: ProviderRequest, schema: type[T]) -> T:
    """Ask *provider* and return the answer as a validated *schema* instance.

    Errors from parsing and validation are raised outside their except blocks
    so __cause__ and __context__ are None (D-006).
    """
    sent = request.model_copy(update={"response_schema": schema.model_json_schema()})
    # Step 2: call the provider; ProviderError passes through unchanged.
    text = provider.complete(sent)

    # Step 3: answer must be a str.
    if not isinstance(text, str):
        raise ProviderError("provider answer is not text")

    # Step 4: strip whitespace and unwrap Markdown code fences.
    text = text.strip()
    if text.startswith("```"):
        # Remove the first line (the fence opener, e.g. ```json or just ```).
        newline_pos = text.find("\n")
        if newline_pos == -1:
            text = ""
        else:
            text = text[newline_pos + 1:]
        # Remove trailing fence if present.
        if text.endswith("```"):
            text = text[: -3]
        text = text.strip()

    # Step 5: parse JSON.
    _parse_failed = False
    _parsed = None
    try:
        _parsed = json.loads(text)
    except (ValueError, RecursionError):
        _parse_failed = True
    if _parse_failed:
        raise ProviderError("provider answer is not valid JSON")

    # Step 6: must be a dict.
    if not isinstance(_parsed, dict):
        raise ProviderError("provider answer is not a JSON object")

    # Step 7: validate against schema.
    _validate_failed = False
    _result = None
    try:
        _result = schema.model_validate(_parsed)
    except ValidationError:
        _validate_failed = True
    if _validate_failed:
        raise ProviderError(f"provider answer does not match {schema.__name__}")

    return _result  # type: ignore[return-value]
