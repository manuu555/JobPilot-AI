from __future__ import annotations

import json
import os
import re
from typing import Any, Optional
import httpx


class LLMProvider:
    """Provider abstraction supporting OpenAI, Gemini, Anthropic, and deterministic fallback."""

    def __init__(self) -> None:
        self.provider = os.getenv("LLM_PROVIDER", "mock").lower()
        self.timeout = float(os.getenv("REQUEST_TIMEOUT_SECONDS", "25"))
        self.openai_key = os.getenv("OPENAI_API_KEY", "")
        self.openai_model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        self.gemini_key = os.getenv("GEMINI_API_KEY", "")
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
        self.anthropic_key = os.getenv("ANTHROPIC_API_KEY", "")
        self.anthropic_model = os.getenv("ANTHROPIC_MODEL", "claude-3-5-sonnet-latest")

    def is_live_configured(self) -> bool:
        if self.provider == "openai":
            return bool(self.openai_key)
        if self.provider == "gemini":
            return bool(self.gemini_key)
        if self.provider == "anthropic":
            return bool(self.anthropic_key)
        return False

    def _extract_json(self, raw: str) -> dict[str, Any]:
        cleaned = raw.strip()
        fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
        if fence:
            cleaned = fence.group(1).strip()
        return json.loads(cleaned)

    async def complete_json(
        self, system_prompt: str, user_prompt: str, retries: int = 2
    ) -> Optional[dict[str, Any]]:
        if not self.is_live_configured():
            return None

        for _ in range(retries):
            try:
                async with httpx.AsyncClient(timeout=self.timeout) as client:
                    if self.provider == "openai":
                        resp = await client.post(
                            "https://api.openai.com/v1/chat/completions",
                            headers={"Authorization": f"Bearer {self.openai_key}"},
                            json={
                                "model": self.openai_model,
                                "response_format": {"type": "json_object"},
                                "messages": [
                                    {"role": "system", "content": system_prompt},
                                    {"role": "user", "content": user_prompt},
                                ],
                                "temperature": 0.1,
                            },
                        )
                        resp.raise_for_status()
                        content = resp.json()["choices"][0]["message"]["content"]
                        return self._extract_json(content)

                    if self.provider == "gemini":
                        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_key}"
                        resp = await client.post(
                            url,
                            json={
                                "contents": [{"parts": [{"text": f"{system_prompt}\n\n{user_prompt}"}]}],
                                "generationConfig": {
                                    "temperature": 0.1,
                                    "responseMimeType": "application/json",
                                },
                            },
                        )
                        resp.raise_for_status()
                        content = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                        return self._extract_json(content)

                    if self.provider == "anthropic":
                        resp = await client.post(
                            "https://api.anthropic.com/v1/messages",
                            headers={
                                "x-api-key": self.anthropic_key,
                                "anthropic-version": "2023-06-01",
                            },
                            json={
                                "model": self.anthropic_model,
                                "max_tokens": 1800,
                                "system": system_prompt,
                                "messages": [{"role": "user", "content": user_prompt}],
                            },
                        )
                        resp.raise_for_status()
                        content = resp.json()["content"][0]["text"]
                        return self._extract_json(content)
            except Exception:
                continue
        return None
