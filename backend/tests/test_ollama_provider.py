"""Tests for backend/app/ollama_provider.py — one test per acceptance criterion.

All text, keys, model names, prompts and answers in this file are MOCK (fictional).
No real servers are used. Paths are resolved relative to this file.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Callable

import httpx
import pytest

from app.provider import Provider, ProviderError, ProviderRequest
from app.groq_provider import GroqProvider, provider_from_env
from app.ollama_provider import (
    OLLAMA_DEFAULT_BASE_URL,
    OLLAMA_CHAT_PATH,
    OLLAMA_TIMEOUT_SECONDS,
    OllamaProvider,
)

# ---------------------------------------------------------------------------
# Shared MOCK fixtures
# ---------------------------------------------------------------------------

OK_ANSWER = httpx.Response(
    200,
    json={"choices": [{"message": {"role": "assistant", "content": '{"a": 1}'}}]},
)

REQUEST = ProviderRequest(
    task="mock_task",
    system="MOCK system",
    user="MOCK user MOCK-MARKER-POST-77ff",
)


def make_provider(
    handler: Callable,
    model: str = "MOCK-ollama-model",
    base_url: str = OLLAMA_DEFAULT_BASE_URL,
    timeout: float = OLLAMA_TIMEOUT_SECONDS,
) -> OllamaProvider:
    return OllamaProvider(
        model=model,
        base_url=base_url,
        transport=httpx.MockTransport(handler),
        timeout=timeout,
    )


# ---------------------------------------------------------------------------
# Criterion: Same body as Groq
# ---------------------------------------------------------------------------


def test_request_body_no_schema_matches_groq():
    groq = GroqProvider("MOCK-KEY-not-real", "MOCK-model")
    ollama = OllamaProvider("MOCK-model")
    assert ollama.request_body(REQUEST) == groq.request_body(REQUEST)


def test_request_body_with_schema_matches_groq():
    req = REQUEST.model_copy(update={"response_schema": {"type": "object", "b": 2, "a": 1}})
    groq = GroqProvider("MOCK-KEY-not-real", "MOCK-model")
    ollama = OllamaProvider("MOCK-model")
    assert ollama.request_body(req) == groq.request_body(req)


# ---------------------------------------------------------------------------
# Criterion: Where it posts
# ---------------------------------------------------------------------------


def test_complete_posts_to_default_url():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    p.complete(REQUEST)
    req = requests_seen[0]
    assert str(req.url) == "http://127.0.0.1:11434/v1/chat/completions"


def test_complete_posts_to_custom_base_url():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    # Trailing slash is stripped
    p = make_provider(handler, base_url="http://10.0.0.5:8080/")
    p.complete(REQUEST)
    req = requests_seen[0]
    assert str(req.url) == "http://10.0.0.5:8080/v1/chat/completions"


def test_complete_no_authorization_header():
    requests_seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_seen.append(request)
        return OK_ANSWER

    p = make_provider(handler)
    p.complete(REQUEST)
    req = requests_seen[0]
    assert "authorization" not in req.headers


# ---------------------------------------------------------------------------
# Criterion: The answer
# ---------------------------------------------------------------------------


def test_complete_returns_content_string():
    def handler(request: httpx.Request) -> httpx.Response:
        return OK_ANSWER

    p = make_provider(handler)
    result = p.complete(REQUEST)
    assert result == '{"a": 1}'


# ---------------------------------------------------------------------------
# Criterion: The three errors
# ---------------------------------------------------------------------------


def test_connect_error_raises_request_failed():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("MOCK connect error")

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    assert str(exc_info.value) == "provider request failed"
    assert exc_info.value.__cause__ is None
    assert exc_info.value.__context__ is None


def test_500_raises_error_status_with_status_code():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": "MOCK error"})

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    assert str(exc_info.value) == "provider answered with an error status"
    assert exc_info.value.status_code == 500
    assert exc_info.value.__cause__ is None
    assert exc_info.value.__context__ is None


def test_missing_choices_raises_unreadable():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={})

    p = make_provider(handler)
    with pytest.raises(ProviderError) as exc_info:
        p.complete(REQUEST)
    assert str(exc_info.value) == "provider answer is not readable"
    assert exc_info.value.__cause__ is None
    assert exc_info.value.__context__ is None


def test_errors_contain_no_request_text():
    _MARKER = "MOCK-MARKER-POST-77ff"

    def handler_connect(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("MOCK")

    def handler_500(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={})

    def handler_bad(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={})

    for handler in [handler_connect, handler_500, handler_bad]:
        p = make_provider(handler)
        with pytest.raises(ProviderError) as exc_info:
            p.complete(REQUEST)
        assert _MARKER not in str(exc_info.value)


# ---------------------------------------------------------------------------
# Criterion: Configuration errors
# ---------------------------------------------------------------------------


def test_empty_model_raises_configured():
    with pytest.raises(ProviderError) as exc_info:
        OllamaProvider("")
    assert str(exc_info.value) == "provider is not configured"


def test_invalid_scheme_raises_configured():
    with pytest.raises(ProviderError) as exc_info:
        OllamaProvider("MOCK-model", base_url="ftp://x")
    assert str(exc_info.value) == "provider is not configured"


# ---------------------------------------------------------------------------
# Criterion: From the environment
# ---------------------------------------------------------------------------


def test_provider_from_env_ollama_default_base_url():
    p = provider_from_env({"LLM_PROVIDER": "ollama", "LLM_MODEL": "MOCK-granite-model"})
    assert isinstance(p, OllamaProvider)
    assert p.model == "MOCK-granite-model"
    assert p.base_url == "http://127.0.0.1:11434"


def test_provider_from_env_ollama_custom_base_url():
    p = provider_from_env(
        {"LLM_PROVIDER": "ollama", "LLM_MODEL": "MOCK-granite-model", "LLM_BASE_URL": "http://127.0.0.1:9999"}
    )
    assert isinstance(p, OllamaProvider)
    assert p.base_url == "http://127.0.0.1:9999"


def test_provider_from_env_ollama_no_model_raises_configured():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "ollama"})
    assert str(exc_info.value) == "provider is not configured"


# ---------------------------------------------------------------------------
# Criterion: Groq is unchanged
# ---------------------------------------------------------------------------


def test_provider_from_env_groq_still_works():
    p = provider_from_env(
        {"LLM_PROVIDER": "groq", "LLM_API_KEY": "MOCK-KEY-not-real", "LLM_MODEL": "mock-model"}
    )
    assert isinstance(p, GroqProvider)


def test_provider_from_env_fake_still_raises_unknown():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "fake"})
    assert str(exc_info.value) == "unknown provider"


def test_provider_from_env_openai_still_raises_unknown():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "openai"})
    assert str(exc_info.value) == "unknown provider"


def test_provider_from_env_other_still_raises_unknown():
    with pytest.raises(ProviderError) as exc_info:
        provider_from_env({"LLM_PROVIDER": "other"})
    assert str(exc_info.value) == "unknown provider"


# ---------------------------------------------------------------------------
# Criterion: Forbidden strings in ollama_provider.py
# ---------------------------------------------------------------------------


def test_ollama_provider_py_no_forbidden_strings():
    src_path = Path(__file__).resolve().parent.parent / "app" / "ollama_provider.py"
    source = src_path.read_text(encoding="utf-8")
    forbidden = [
        "os.environ",
        "getenv",
        "import os",
        "from os",
        "print(",
        "logging",
        "open(",
    ]
    for token in forbidden:
        assert token not in source, f"Forbidden string found in ollama_provider.py: {token!r}"
