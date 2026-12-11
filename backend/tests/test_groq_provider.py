"""Tests for backend/app/groq_provider.py — one test per acceptance criterion.

All text, keys, model names, prompts and answers in this file are MOCK (fictional).
No real API keys or posts are used. Paths are resolved relative to this file.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Callable

import httpx
import pytest
from pydantic import BaseModel

from app.provider import Provider, ProviderError, ProviderRequest, complete_json
from app.groq_provider import (
    GROQ_CHAT_URL,
    GROQ_TIMEOUT_SECONDS,
    SCHEMA_INSTRUCTION,
    GroqProvider,
    provider_from_env,
)

# ---------------------------------------------------------------------------
# Shared MOCK fixtures (fictional data only)
# ---------------------------------------------------------------------------

# MOCK answer object as defined by the acceptance criteria
OK_ANSWER = httpx.Response(
    200,
    json={"choices": [{"message": {"role": "assistant", "content": '{"quotes": ["MOCK"]}'}}]},
)

# MOCK request as defined by the acceptance criteria
REQUEST = ProviderRequest(
    task="mock_task",
    system="MOCK system",
    user="MOCK user MOCK-MARKER-POST-93ab",
)


class Quotes(BaseModel):
    """MOCK schema for testing — fictional."""
    quotes: list[str]


def make_provider(handler: Callable, timeout: float = GROQ_TIMEOUT_SECONDS) -> GroqProvider:
    """Build a GroqProvider with a MockTransport. All values are MOCK."""
    return GroqProvider(
        api_key="MOCK-KEY-not-real",
        model="mock-model",
        transport=httpx.MockTransport(handler),
        timeout=timeout,
    )


# ---------------------------------------------------------------------------
# Criterion: Constants and name
# ---------------------------------------------------------------------------


def test_groq_chat_url():
    assert GROQ_CHAT_URL == "https://api.groq.com/openai/v1/chat/completions"


def test_groq_timeout_seconds():
    assert GROQ_TIMEOUT_SECONDS == 30.0


def test_groq_provider_name():
    assert GroqProvider.name == "groq"


def test_groq_provider_is_provider():
    p = GroqProvider("MOCK-KEY-not-real", "mock-model")
    assert isinstance(p, Provider)


# ---------------------------------------------------------------------------
# Criterion: Configuration is required
# ---------------------------------------------------------------------------


def test_empty_api_key_raises():
    with pytest.raises(ProviderError) as exc_info:
        GroqProvider("", "mock-model")
    assert str(exc_info.value) == "provider is not configured"


def test_empty_model_raises():
    with pytest.raises(ProviderError) as exc_info:
        GroqProvider("MOCK-KEY-not-real", "")
    assert str(exc_info.value) == "provider is not configured"


# ---------------------------------------------------------------------------
# Criterion: The key is not shown
# ---------------------------------------------------------------------------


def test_repr_no_key():
    p = GroqProvider("MOCK-KEY-not-real", "mock-model")
    assert repr(p) == "GroqProvider(model='mock-model')"
    assert "MOCK-KEY-not-real" not in repr(p)


# ---------------------------------------------------------------------------
# Criterion: The body without a schema
# ---------------------------------------------------------------------------


def test_request_body_no_schema():
    p = GroqProvider("MOCK-KEY-not-real", "mock-model")
    body = p.request_body(REQUEST)
    assert body == {
        "model": "mock-model",
        "temperature": 0,
        "messages": [
            {"role": "system", "content": "MOCK system"},
            {"role": "user", "content": "MOCK user MOCK-MARKER-POST-93ab"},
        ],
    }
    assert "response_format" not in body


# ---------------------------------------------------------------------------
# Criterion: The body with a schema
# ---------------------------------------------------------------------------


def test_request_body_with_schema_sorts_keys():
    req = REQUEST.model_copy(update={"response_schema": {"type": "object", "b": 1, "a": 2}})
    p = GroqProvider("MOCK-KEY-not-real", "mock-model")
    body = p.request_body(req)
    assert body["response_format"] == {"type": "json_object"}
    system = body["messages"][0]["content"]
    assert system == 'MOCK system\n\nAnswer with one JSON object that matches this JSON Schema:\n{"a": 2, "b": 1, "type": "object"}'
    # User message is unchanged
    assert body["messages"][1]["content"] == "MOCK user MOCK-MARKER-POST-93ab"


def test_request_body_with_empty_schema():
    req = REQUEST.model_copy(update={"response_schema": {}})
    p = GroqProvider("MOCK-KEY-not-real", "mock-model")
    body = p.request_body(req)
    assert body["response_format"] == {"type": "json_object"}
    system = body["messages"][0]["content"]
    assert system.endswith("\n{}")


# ---------------------------------------------------------------------------
# Criterion: One request — content and return value
# ---------------------------------------------------------------------------


def test_complete_returns_content_string():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    result = p.complete(REQUEST)
    assert result == '{"quotes": ["MOCK"]}'
    assert len(requests_seen) == 1


def test_complete_returns_exact_string_with_whitespace():
    """complete() returns the content string without any stripping."""
    requests_seen: list[httpx.Request] = []
    spaced_content = ' {"quotes": ["MOCK"]}\n'

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return httpx.Response(
            200,
            json={"choices": [{"message": {"role": "assistant", "content": spaced_content}}]},
        )

    p = make_provider(handler)
    result = p.complete(REQUEST)
    assert result == spaced_content
    assert len(requests_seen) == 1


def test_complete_request_method_and_url():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    p.complete(REQUEST)
    req = requests_seen[0]
    assert req.method == "POST"
    assert str(req.url) == GROQ_CHAT_URL


def test_complete_request_auth_header():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    p.complete(REQUEST)
    req = requests_seen[0]
    assert req.headers["authorization"] == "Bearer MOCK-KEY-not-real"


def test_complete_request_body_matches():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    p.complete(REQUEST)
    req = requests_seen[0]
    assert json.loads(req.content) == p.request_body(REQUEST)


def test_complete_request_timeout_extensions():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    p.complete(REQUEST)
    req = requests_seen[0]
    assert req.extensions["timeout"] == {
        "connect": 30.0,
        "read": 30.0,
        "write": 30.0,
        "pool": 30.0,
    }


# ---------------------------------------------------------------------------
# Criterion: Another time limit
# ---------------------------------------------------------------------------


def test_complete_custom_timeout():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler, timeout=5.0)
    p.complete(REQUEST)
    req = requests_seen[0]
    assert req.extensions["timeout"] == {
        "connect": 5.0,
        "read": 5.0,
        "write": 5.0,
        "pool": 5.0,
    }


# ---------------------------------------------------------------------------
# Criterion: With complete_json
# ---------------------------------------------------------------------------


def test_complete_with_complete_json():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    result = complete_json(p, REQUEST, Quotes)
    assert result == Quotes(quotes=["MOCK"])
    req = requests_seen[0]
    body = json.loads(req.content)
    assert body["response_format"] == {"type": "json_object"}
    system = body["messages"][0]["content"]
    assert system.startswith("MOCK system")
    assert SCHEMA_INSTRUCTION in system


# ---------------------------------------------------------------------------
# Criterion: Error statuses
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("status_code", [201, 302, 400, 401, 403, 500, 503])
def test_error_status_raises(status_code: int):
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return httpx.Response(
            status_code,
            json={"error": {"message": "MOCK error MOCK-MARKER-ANSWER-5d2c"}},
        )

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    assert str(exc_info.value) == "provider answered with an error status"
    assert len(requests_seen) == 1


# ---------------------------------------------------------------------------
# Criterion: Unreadable answers
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, content=b"not json"),
        httpx.Response(200, json={}),
        httpx.Response(200, json={"choices": []}),
        httpx.Response(200, json={"choices": [{}]}),
        httpx.Response(200, json={"choices": [{"message": {"content": None}}]}),
        httpx.Response(200, json={"choices": [{"message": {"content": 7}}]}),
        httpx.Response(200, json={"choices": "MOCK"}),
        httpx.Response(
            200,
            content=b"[" * 100000,
            headers={"content-type": "application/json"},
        ),
    ],
)
def test_unreadable_answer_raises(response: httpx.Response):
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return response

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    assert str(exc_info.value) == "provider answer is not readable"
    assert len(requests_seen) == 1


# ---------------------------------------------------------------------------
# Criterion: Transport errors
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "exc",
    [
        httpx.ConnectTimeout("MOCK"),
        httpx.ReadTimeout("MOCK"),
        httpx.ConnectError("MOCK"),
    ],
)
def test_transport_error_raises(exc: httpx.HTTPError):
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        raise exc

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    assert str(exc_info.value) == "provider request failed"
    assert len(requests_seen) == 1


def test_transport_http_error_on_close_raises():
    """HTTPError raised during Client.__exit__ (close) is caught by the outer try.

    Uses a custom BaseTransport that raises httpx.RemoteProtocolError on close().
    All text is MOCK (fictional).
    """

    class CloseErrorTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            # Return a valid MOCK response; the error happens on close.
            return OK_ANSWER

        def close(self) -> None:
            raise httpx.RemoteProtocolError("MOCK close error")

    p = GroqProvider(
        api_key="MOCK-KEY-not-real",
        model="mock-model",
        transport=CloseErrorTransport(),
    )
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    assert str(exc_info.value) == "provider request failed"
    assert exc_info.value.__cause__ is None
    assert exc_info.value.__context__ is None


# ---------------------------------------------------------------------------
# Criterion: Errors carry nothing
# ---------------------------------------------------------------------------


_MOCK_KEY = "MOCK-KEY-not-real"
_MOCK_MARKER_POST = "MOCK-MARKER-POST-93ab"
_MOCK_MARKER_ANSWER = "MOCK-MARKER-ANSWER-5d2c"


def _assert_clean_error(exc_info: pytest.ExceptionInfo) -> None:
    err = exc_info.value
    assert err.__cause__ is None
    assert err.__context__ is None
    assert _MOCK_KEY not in str(err)
    assert _MOCK_MARKER_POST not in str(err)
    assert _MOCK_MARKER_ANSWER not in str(err)


@pytest.mark.parametrize("status_code", [201, 302, 400, 401, 403, 500, 503])
def test_error_status_carries_nothing(status_code: int):
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return httpx.Response(
            status_code,
            json={"error": {"message": "MOCK error MOCK-MARKER-ANSWER-5d2c"}},
        )

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    _assert_clean_error(exc_info)
    assert len(requests_seen) == 1


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, content=b"not json"),
        httpx.Response(200, json={}),
        httpx.Response(200, json={"choices": []}),
        httpx.Response(200, json={"choices": [{}]}),
        httpx.Response(200, json={"choices": [{"message": {"content": None}}]}),
        httpx.Response(200, json={"choices": [{"message": {"content": 7}}]}),
        httpx.Response(200, json={"choices": "MOCK"}),
        httpx.Response(
            200,
            content=b"[" * 100000,
            headers={"content-type": "application/json"},
        ),
    ],
)
def test_unreadable_answer_carries_nothing(response: httpx.Response):
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return response

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    _assert_clean_error(exc_info)
    assert len(requests_seen) == 1


@pytest.mark.parametrize(
    "exc",
    [
        httpx.ConnectTimeout("MOCK"),
        httpx.ReadTimeout("MOCK"),
        httpx.ConnectError("MOCK"),
    ],
)
def test_transport_error_carries_nothing(exc: httpx.HTTPError):
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        raise exc

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    _assert_clean_error(exc_info)
    assert len(requests_seen) == 1


# ---------------------------------------------------------------------------
# Criterion: Settings (provider_from_env)
# ---------------------------------------------------------------------------


def test_provider_from_env_groq_ok():
    p = provider_from_env(
        {"LLM_PROVIDER": "groq", "LLM_API_KEY": "MOCK-KEY-not-real", "LLM_MODEL": "mock-model"}
    )
    assert isinstance(p, GroqProvider)
    assert p.model == "mock-model"


def test_provider_from_env_empty_dict_raises_configured():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({})
    assert str(exc_info.value) == "provider is not configured"


def test_provider_from_env_empty_llm_provider_raises_configured():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": ""})
    assert str(exc_info.value) == "provider is not configured"


def test_provider_from_env_groq_no_model_raises_configured():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "groq", "LLM_API_KEY": "MOCK-KEY-not-real"})
    assert str(exc_info.value) == "provider is not configured"


def test_provider_from_env_groq_empty_key_raises_configured():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "groq", "LLM_API_KEY": "", "LLM_MODEL": "mock-model"})
    assert str(exc_info.value) == "provider is not configured"


def test_provider_from_env_fake_raises_unknown():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "fake"})
    assert str(exc_info.value) == "unknown provider"


def test_provider_from_env_openai_raises_unknown():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "openai"})
    assert str(exc_info.value) == "unknown provider"


# ---------------------------------------------------------------------------
# Criterion: .env.example has exactly the four required lines
# ---------------------------------------------------------------------------


def test_env_example_lines():
    env_path = Path(__file__).resolve().parent.parent / ".env.example"
    lines = env_path.read_text(encoding="utf-8").splitlines()
    assert lines == [
        "# Copy this file to .env, which is git-ignored; never commit values.",
        "LLM_PROVIDER=",
        "LLM_API_KEY=",
        "LLM_MODEL=",
        "# Optional: a free OpenAlex API key for source search. Search works without it, with a lower daily limit.",
        "OPENALEX_API_KEY=",
    ]


# ---------------------------------------------------------------------------
# Criterion: Source text — groq_provider.py contains no forbidden strings
# ---------------------------------------------------------------------------


def test_groq_provider_py_no_forbidden_strings():
    src_path = Path(__file__).resolve().parent.parent / "app" / "groq_provider.py"
    source = src_path.read_text(encoding="utf-8")
    forbidden = [
        "gsk_",
        "os.environ",
        "getenv",
        "import os",
        "from os",
        "print(",
        "logging",
        "open(",
    ]
    for token in forbidden:
        assert token not in source, f"Forbidden string found in groq_provider.py: {token!r}"


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): a rate-limited request is tried again
# ---------------------------------------------------------------------------


def _rate_limit_provider(statuses: list[int], waits: list[float], headers: dict | None = None) -> tuple[GroqProvider, list]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        status = statuses[min(len(seen) - 1, len(statuses) - 1)]
        if status == 200:
            return httpx.Response(200, json={"choices": [{"message": {"content": "MOCK answer"}}]})
        return httpx.Response(status, headers=headers or {}, json={"error": "MOCK"})

    provider = GroqProvider(api_key="MOCK-KEY-not-real", model="mock-model",
                            transport=httpx.MockTransport(handler), sleep=waits.append)
    return provider, seen


def test_rate_limit_then_success():
    """MOCK: 429, 429, 200 gives the answer after three requests and two waits."""
    waits: list[float] = []
    provider, seen = _rate_limit_provider([429, 429, 200], waits)
    assert provider.complete(ProviderRequest(task="t", system="MOCK", user="MOCK")) == "MOCK answer"
    assert len(seen) == 3
    assert waits == [3.0, 8.0]


def test_rate_limit_gives_up():
    """MOCK: 429 every time gives a ProviderError with status 429 after five requests."""
    waits: list[float] = []
    provider, seen = _rate_limit_provider([429], waits)
    with pytest.raises(ProviderError) as info:
        provider.complete(ProviderRequest(task="t", system="MOCK", user="MOCK"))
    assert info.value.status_code == 429
    assert len(seen) == 5
    assert waits == [3.0, 8.0, 15.0, 20.0]


def test_rate_limit_honours_retry_after_with_a_cap():
    """MOCK: 'retry-after' longer than the fixed wait is used, capped at 20 s."""
    waits: list[float] = []
    provider, _ = _rate_limit_provider([429, 200], waits, headers={"retry-after": "7"})
    provider.complete(ProviderRequest(task="t", system="MOCK", user="MOCK"))
    assert waits == [7.0]
    waits2: list[float] = []
    provider2, _ = _rate_limit_provider([429, 200], waits2, headers={"retry-after": "45"})
    provider2.complete(ProviderRequest(task="t", system="MOCK", user="MOCK"))
    assert waits2 == [20.0]


def test_rate_limit_with_a_long_retry_after_fails_at_once():
    """MOCK: 'retry-after' above a minute is a daily allowance: no wait, no second request.
    (Before the review of the night branch, such a request was retried four times, 20 s apart.)"""
    waits: list[float] = []
    provider, seen = _rate_limit_provider([429, 200], waits, headers={"retry-after": "300"})
    with pytest.raises(ProviderError) as info:
        provider.complete(ProviderRequest(task="t", system="MOCK", user="MOCK"))
    assert info.value.status_code == 429
    assert len(seen) == 1 and waits == []


def test_other_error_status_is_not_retried():
    """MOCK: a 500 is not tried again."""
    waits: list[float] = []
    provider, seen = _rate_limit_provider([500, 200], waits)
    with pytest.raises(ProviderError):
        provider.complete(ProviderRequest(task="t", system="MOCK", user="MOCK"))
    assert len(seen) == 1 and waits == []
