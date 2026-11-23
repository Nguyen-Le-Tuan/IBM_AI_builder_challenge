"""Tests for backend/app/provider.py — one test per acceptance criterion.

All text in this file is MOCK (fictional); no real data or keys are used.
Paths are resolved relative to this file so the tests work from any cwd.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import BaseModel, ValidationError

from app.provider import (
    FakeProvider,
    Provider,
    ProviderError,
    ProviderRequest,
    complete_json,
)

# ---------------------------------------------------------------------------
# Small test schema (defined by the acceptance criteria)
# ---------------------------------------------------------------------------


class Quotes(BaseModel):
    model_config = {"extra": "forbid"}

    quotes: list[str]


# ---------------------------------------------------------------------------
# Helper — builds a ProviderRequest with MOCK default values
# ---------------------------------------------------------------------------


def req(task: str = "t", user: str = "MOCK user text") -> ProviderRequest:
    return ProviderRequest(task=task, system="MOCK system text", user=user)


# ---------------------------------------------------------------------------
# Criterion: Request validates correctly
# ---------------------------------------------------------------------------


def test_request_valid():
    r = ProviderRequest(task="extract_claims", system="s", user="u")
    assert r.response_schema is None


def test_request_unknown_field_raises():
    with pytest.raises(ValidationError):
        ProviderRequest(task="t", system="s", user="u", bogus="x")  # type: ignore[call-arg]


def test_request_missing_user_raises():
    with pytest.raises(ValidationError):
        ProviderRequest(task="t", system="s")  # type: ignore[call-arg]


def test_request_empty_task_raises():
    with pytest.raises(ValidationError):
        ProviderRequest(task="", system="s", user="u")


# ---------------------------------------------------------------------------
# Criterion: The fake is a Provider
# ---------------------------------------------------------------------------


def test_fake_is_provider():
    assert isinstance(FakeProvider({}), Provider)


def test_fake_name():
    assert FakeProvider({}).name == "fake"


# ---------------------------------------------------------------------------
# Criterion: One answer returned on every call
# ---------------------------------------------------------------------------


def test_one_answer_every_call():
    fake = FakeProvider({"t": "A"})
    assert fake.complete(req()) == "A"
    assert fake.complete(req()) == "A"
    assert fake.complete(req()) == "A"


# ---------------------------------------------------------------------------
# Criterion: Answers in order (list and tuple)
# ---------------------------------------------------------------------------


def test_answers_in_order_list():
    fake = FakeProvider({"t": ["A", "B"]})
    assert fake.complete(req()) == "A"
    assert fake.complete(req()) == "B"
    with pytest.raises(ProviderError) as exc_info:
        fake.complete(req())
    assert str(exc_info.value) == "fake provider has no answer left for task 't'"


def test_answers_in_order_tuple():
    fake = FakeProvider({"t": ("A", "B")})
    assert fake.complete(req()) == "A"
    assert fake.complete(req()) == "B"
    with pytest.raises(ProviderError) as exc_info:
        fake.complete(req())
    assert str(exc_info.value) == "fake provider has no answer left for task 't'"


# ---------------------------------------------------------------------------
# Criterion: Unknown task raises ProviderError with correct message
# ---------------------------------------------------------------------------


def test_unknown_task():
    fake = FakeProvider({"t": "A"})
    with pytest.raises(ProviderError) as exc_info:
        fake.complete(req(task="other"))
    assert str(exc_info.value) == "fake provider has no answer for task 'other'"


# ---------------------------------------------------------------------------
# Criterion: Scripted failures
# ---------------------------------------------------------------------------


def test_scripted_failure_single():
    err = ProviderError("MOCK failure")
    fake = FakeProvider({"t": err})
    with pytest.raises(ProviderError) as exc_info:
        fake.complete(req())
    assert exc_info.value is err
    # Every subsequent call raises the same object too
    with pytest.raises(ProviderError) as exc_info2:
        fake.complete(req())
    assert exc_info2.value is err


def test_scripted_failure_in_list():
    err = ProviderError("MOCK failure")
    fake = FakeProvider({"t": ["A", err, "B"]})
    assert fake.complete(req()) == "A"
    with pytest.raises(ProviderError) as exc_info:
        fake.complete(req())
    assert exc_info.value is err
    assert fake.complete(req()) == "B"


# ---------------------------------------------------------------------------
# Criterion: Tasks are independent
# ---------------------------------------------------------------------------


def test_tasks_are_independent():
    fake = FakeProvider({"a": ["A1", "A2"], "b": ["B1", "B2"]})
    assert fake.complete(req(task="a")) == "A1"
    assert fake.complete(req(task="b")) == "B1"
    assert fake.complete(req(task="a")) == "A2"
    assert fake.complete(req(task="b")) == "B2"


# ---------------------------------------------------------------------------
# Criterion: Calls are recorded
# ---------------------------------------------------------------------------


def test_calls_are_recorded():
    err = ProviderError("MOCK failure")
    fake = FakeProvider({"t": ["A", "B", err]})

    r1 = req(task="t", user="MOCK u1")
    r2 = req(task="t", user="MOCK u2")
    r3 = req(task="t", user="MOCK u3")

    fake.complete(r1)
    fake.complete(r2)
    with pytest.raises(ProviderError):
        fake.complete(r3)

    assert len(fake.calls) == 3
    assert fake.calls[0] == r1
    assert fake.calls[1] == r2
    assert fake.calls[2] == r3


def test_call_recorded_before_error():
    """A request is appended before its answer is chosen, so raises are also recorded."""
    fake = FakeProvider({"t": ProviderError("MOCK failure")})
    r = req()
    with pytest.raises(ProviderError):
        fake.complete(r)
    assert len(fake.calls) == 1
    assert fake.calls[0] == r


# ---------------------------------------------------------------------------
# Criterion: The table is copied
# ---------------------------------------------------------------------------


def test_table_is_copied_dict_mutation():
    table: dict = {"t": "A"}
    fake = FakeProvider(table)
    table["t"] = "X"  # mutate original
    assert fake.complete(req()) == "A"


def test_table_is_copied_new_key():
    table: dict = {"t": "A"}
    fake = FakeProvider(table)
    table["new"] = "Y"  # add key to original
    with pytest.raises(ProviderError):
        fake.complete(req(task="new"))


def test_table_is_copied_list_append():
    lst: list = ["A"]
    table: dict = {"t": lst}
    fake = FakeProvider(table)
    lst.append("B")  # mutate original list
    assert fake.complete(req()) == "A"
    with pytest.raises(ProviderError):
        fake.complete(req())  # list inside fake still has only 1 item


# ---------------------------------------------------------------------------
# Criterion: Deterministic
# ---------------------------------------------------------------------------


def test_deterministic():
    table = {"t": ["A", "B"]}
    fake1 = FakeProvider(table)
    fake2 = FakeProvider(table)
    assert fake1.complete(req()) == fake2.complete(req())
    assert fake1.complete(req()) == fake2.complete(req())


# ---------------------------------------------------------------------------
# Criterion: complete_json parses plain JSON
# ---------------------------------------------------------------------------


def test_complete_json_plain():
    fake = FakeProvider({"t": '{"quotes": ["a", "b"]}'})
    result = complete_json(fake, req(), Quotes)
    assert isinstance(result, Quotes)
    assert result.quotes == ["a", "b"]


# ---------------------------------------------------------------------------
# Criterion: Code fences and whitespace
# ---------------------------------------------------------------------------


def test_complete_json_fence_with_lang():
    answer = "```json\n{\"quotes\": [\"a\"]}\n```"
    fake = FakeProvider({"t": answer})
    result = complete_json(fake, req(), Quotes)
    assert result == Quotes(quotes=["a"])


def test_complete_json_fence_no_lang():
    answer = "```\n{\"quotes\": [\"a\"]}\n```"
    fake = FakeProvider({"t": answer})
    result = complete_json(fake, req(), Quotes)
    assert result == Quotes(quotes=["a"])


def test_complete_json_whitespace():
    answer = "\n  {\"quotes\": [\"a\"]}  \n"
    fake = FakeProvider({"t": answer})
    result = complete_json(fake, req(), Quotes)
    assert result == Quotes(quotes=["a"])


# ---------------------------------------------------------------------------
# Criterion: The schema is sent; the original request is not changed
# ---------------------------------------------------------------------------


def test_complete_json_schema_sent_request_unchanged():
    fake = FakeProvider({"t": '{"quotes": ["x"]}'})
    original = req()
    assert original.response_schema is None

    complete_json(fake, original, Quotes)

    assert original.response_schema is None
    assert fake.calls[0].task == original.task
    assert fake.calls[0].system == original.system
    assert fake.calls[0].user == original.user
    assert fake.calls[0].response_schema == Quotes.model_json_schema()


# ---------------------------------------------------------------------------
# Criterion: Not valid JSON
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "answer",
    [
        "not json",
        "",
        "```json",  # fence opener only, no newline, stripped to empty
        '{"quotes": ["a"]} and more',
        "1" * 5000,
    ],
)
def test_complete_json_not_valid_json(answer: str):
    fake = FakeProvider({"t": answer})
    with pytest.raises(ProviderError) as exc_info:
        complete_json(fake, req(), Quotes)
    assert str(exc_info.value) == "provider answer is not valid JSON"


# ---------------------------------------------------------------------------
# Criterion: Not a JSON object
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "answer",
    [
        '["a"]',
        '"text"',
        "3",
        "null",
    ],
)
def test_complete_json_not_json_object(answer: str):
    fake = FakeProvider({"t": answer})
    with pytest.raises(ProviderError) as exc_info:
        complete_json(fake, req(), Quotes)
    assert str(exc_info.value) == "provider answer is not a JSON object"


# ---------------------------------------------------------------------------
# Criterion: Wrong shape
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "answer",
    [
        '{"quotes": "a"}',
        '{"quotes": ["a"], "extra": 1}',
        "{}",
    ],
)
def test_complete_json_wrong_shape(answer: str):
    fake = FakeProvider({"t": answer})
    with pytest.raises(ProviderError) as exc_info:
        complete_json(fake, req(), Quotes)
    assert str(exc_info.value) == "provider answer does not match Quotes"


# ---------------------------------------------------------------------------
# Criterion: Not text — provider returns non-str
# ---------------------------------------------------------------------------


class _NoneProvider:
    name = "none-provider"

    def complete(self, request: ProviderRequest) -> str:  # type: ignore[override]
        return None  # type: ignore[return-value]


class _BytesProvider:
    name = "bytes-provider"

    def complete(self, request: ProviderRequest) -> str:  # type: ignore[override]
        return b"{}"  # type: ignore[return-value]


def test_complete_json_not_text_none():
    with pytest.raises(ProviderError) as exc_info:
        complete_json(_NoneProvider(), req(), Quotes)  # type: ignore[arg-type]
    assert str(exc_info.value) == "provider answer is not text"


def test_complete_json_not_text_bytes():
    with pytest.raises(ProviderError) as exc_info:
        complete_json(_BytesProvider(), req(), Quotes)  # type: ignore[arg-type]
    assert str(exc_info.value) == "provider answer is not text"


# ---------------------------------------------------------------------------
# Criterion: A provider's error passes through
# ---------------------------------------------------------------------------


def test_complete_json_provider_error_passthrough():
    err = ProviderError("MOCK failure")
    fake = FakeProvider({"t": err})
    with pytest.raises(ProviderError) as exc_info:
        complete_json(fake, req(), Quotes)
    assert exc_info.value is err


# ---------------------------------------------------------------------------
# Criterion: Nothing leaks into the error
# ---------------------------------------------------------------------------


_MARKER_REQ = "MOCK-MARKER-REQ-3b9f"
_MARKER_ANS = "MOCK-MARKER-ANS-8c2e"


@pytest.mark.parametrize(
    "answer",
    [
        # not valid JSON (contains the marker so it cannot be parsed)
        f'not json {_MARKER_ANS}',
        # not an object (a JSON array containing the marker)
        f'["{_MARKER_ANS}"]',
        # wrong shape (a JSON object with the marker in a value)
        f'{{"wrong_key": "{_MARKER_ANS}"}}',
    ],
)
def test_nothing_leaks_into_error(answer: str):
    request = ProviderRequest(
        task="t",
        system="MOCK system",
        user=f"MOCK user {_MARKER_REQ}",
    )
    fake = FakeProvider({"t": answer})
    with pytest.raises(ProviderError) as exc_info:
        complete_json(fake, request, Quotes)
    err = exc_info.value
    assert _MARKER_REQ not in str(err)
    assert _MARKER_ANS not in str(err)
    assert err.__cause__ is None
    assert err.__context__ is None


# ---------------------------------------------------------------------------
# Criterion: provider.py contains no forbidden strings
# ---------------------------------------------------------------------------


def test_provider_py_no_forbidden_strings():
    provider_path = Path(__file__).resolve().parent.parent / "app" / "provider.py"
    source = provider_path.read_text(encoding="utf-8")
    forbidden = [
        "print(",
        "import logging",
        "os.environ",
        "import httpx",
        "import socket",
        "import random",
    ]
    for token in forbidden:
        assert token not in source, f"Forbidden string found in provider.py: {token!r}"
