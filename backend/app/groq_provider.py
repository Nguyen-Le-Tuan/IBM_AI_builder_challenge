"""GroqProvider: sends a ProviderRequest to Groq's chat completions endpoint.

Standard library (json, typing), httpx, and app.provider only. No new dependency.

Data-handling note (D-006): no file, no cache, no log. Request and answer text
never appear in error messages. All ProviderErrors are raised outside their
except blocks so __cause__ and __context__ are None.
"""

from __future__ import annotations

import json
from typing import Mapping, Optional

import httpx

from app.provider import Provider, ProviderError, ProviderRequest

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_TIMEOUT_SECONDS = 30.0
SCHEMA_INSTRUCTION = "Answer with one JSON object that matches this JSON Schema:"


class GroqProvider:
    name = "groq"

    def __init__(
        self,
        api_key: str,
        model: str,
        transport: Optional[httpx.BaseTransport] = None,
        timeout: float = GROQ_TIMEOUT_SECONDS,
    ) -> None:
        if not api_key or not model:
            raise ProviderError("provider is not configured")
        self._api_key = api_key
        self.model = model
        self._transport = transport
        self._timeout = timeout

    def __repr__(self) -> str:
        return f"GroqProvider(model={self.model!r})"

    def request_body(self, request: ProviderRequest) -> dict:
        if request.response_schema is None:
            system = request.system
            body: dict = {
                "model": self.model,
                "temperature": 0,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": request.user},
                ],
            }
        else:
            schema_str = json.dumps(request.response_schema, sort_keys=True)
            system = request.system + "\n\n" + SCHEMA_INSTRUCTION + "\n" + schema_str
            body = {
                "model": self.model,
                "temperature": 0,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": request.user},
                ],
                "response_format": {"type": "json_object"},
            }
        return body

    def complete(self, request: ProviderRequest) -> str:
        body = self.request_body(request)
        _http_error = False
        _bad_status = False
        _unreadable = False
        _result: Optional[str] = None

        try:
            with httpx.Client(transport=self._transport, timeout=self._timeout) as client:
                response = client.post(
                    GROQ_CHAT_URL,
                    json=body,
                    headers={"Authorization": f"Bearer {self._api_key}"},
                )
        except httpx.HTTPError:
            _http_error = True

        if _http_error:
            raise ProviderError("provider request failed")

        if response.status_code != 200:
            _bad_status = True

        if _bad_status:
            raise ProviderError("provider answered with an error status", status_code=response.status_code)

        try:
            value = response.json()["choices"][0]["message"]["content"]
            if not isinstance(value, str):
                _unreadable = True
            else:
                _result = value
        except (ValueError, KeyError, IndexError, TypeError, RecursionError):
            _unreadable = True

        if _unreadable:
            raise ProviderError("provider answer is not readable")

        return _result  # type: ignore[return-value]


def provider_from_env(env: Mapping[str, str]) -> Provider:
    """Build a provider from the given environment mapping.

    Reads LLM_PROVIDER, LLM_API_KEY, LLM_MODEL and LLM_BASE_URL from *env*.
    The module itself never reads the process environment.
    """
    provider_name = env.get("LLM_PROVIDER", "")
    if not provider_name:
        raise ProviderError("provider is not configured")
    if provider_name == "groq":
        return GroqProvider(
            api_key=env.get("LLM_API_KEY", ""),
            model=env.get("LLM_MODEL", ""),
        )
    if provider_name == "ollama":
        from app.ollama_provider import OllamaProvider
        return OllamaProvider(model=env.get("LLM_MODEL", ""), base_url=env.get("LLM_BASE_URL", ""))
    raise ProviderError("unknown provider")
