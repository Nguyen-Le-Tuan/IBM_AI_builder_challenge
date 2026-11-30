"""OllamaProvider: sends a ProviderRequest to Ollama's OpenAI-compatible endpoint.

Standard library (json, typing), httpx, and app.provider only. No new dependency.

Data-handling note (D-006):
- This module reads no environment variable.
- It writes no file, no cache and no log.
- Request and answer text never appear in error messages.
- Ollama's OpenAI-compatible JSON mode is assumed, not checked here.

All ProviderErrors are raised outside their except blocks so __cause__ and
__context__ are None.
"""

from __future__ import annotations

import json
from typing import Optional

import httpx

from app.provider import ProviderError, ProviderRequest
from app.groq_provider import SCHEMA_INSTRUCTION

OLLAMA_DEFAULT_BASE_URL = "http://127.0.0.1:11434"
OLLAMA_CHAT_PATH = "/v1/chat/completions"
OLLAMA_TIMEOUT_SECONDS = 120.0


class OllamaProvider:
    name = "ollama"

    def __init__(
        self,
        model: str,
        base_url: str = OLLAMA_DEFAULT_BASE_URL,
        transport: Optional[httpx.BaseTransport] = None,
        timeout: float = OLLAMA_TIMEOUT_SECONDS,
    ) -> None:
        if not model:
            raise ProviderError("provider is not configured")
        if not base_url:
            base_url = OLLAMA_DEFAULT_BASE_URL
        if not base_url.startswith("http://") and not base_url.startswith("https://"):
            raise ProviderError("provider is not configured")
        # Remove one trailing slash
        if base_url.endswith("/"):
            base_url = base_url[:-1]
        self.model = model
        self.base_url = base_url
        self._transport = transport
        self._timeout = timeout

    def __repr__(self) -> str:
        return f"OllamaProvider(model={self.model!r})"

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
                    self.base_url + OLLAMA_CHAT_PATH,
                    json=body,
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
