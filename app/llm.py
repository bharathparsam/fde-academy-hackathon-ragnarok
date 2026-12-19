"""Structured model calls for planning and composing, with provider fallback."""
from __future__ import annotations

import os
from typing import Type

from langchain_core.language_models import BaseChatModel
from pydantic import BaseModel

from app.config import MODEL_FLASH, MODEL_LITE


def _gemini(model: str) -> BaseChatModel:
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=model,
        temperature=0,
        max_retries=2,
        timeout=40,
    )


def _compatible_model(base: str | None, model: str | None, key: str | None):
    if not (base and model and key):
        return None
    from langchain_openai import ChatOpenAI

    return ChatOpenAI(
        base_url=base, model=model, api_key=key, temperature=0, timeout=60, max_retries=0
    )


def _structured_with_fallback(model_id: str, schema: Type[BaseModel]):
    compatible = _compatible_model(
        os.environ.get("FALLBACK_BASE_URL"),
        os.environ.get("FALLBACK_MODEL"),
        os.environ.get("FALLBACK_API_KEY"),
    )
    grok = _compatible_model(
        os.environ.get("XAI_BASE_URL", "https://api.grok.com/v1"),
        os.environ.get("XAI_MODEL", "grok-4.7"),
        os.environ.get("XAI_API_KEY"),
    )
    gemini = _gemini(model_id) if os.environ.get("GOOGLE_API_KEY") else None
    prefer_openrouter = os.environ.get("LLM_PRIMARY", "gemini").strip().lower() == "openrouter"
    models = (compatible, grok, gemini) if prefer_openrouter else (gemini, compatible, grok)

    runnables = []
    for model in models:
        if model is None:
            continue
        if model is compatible and compatible.model_name.startswith("google/gemma-4"):
            # The free Gemma endpoint supports tool calling. Validate its output locally.
            structured = model.with_structured_output(schema, method="function_calling")
        else:
            structured = model.with_structured_output(schema)
        runnables.append(structured | schema.model_validate)

    if not runnables:
        raise RuntimeError("No model configured. Set GOOGLE_API_KEY, FALLBACK_*, or XAI_API_KEY.")
    primary, *fallbacks = runnables
    return primary.with_fallbacks(fallbacks) if fallbacks else primary


def lite_structured(schema: Type[BaseModel]):
    """Flash-Lite, structured output. Use for the planner / routing node."""
    return _structured_with_fallback(MODEL_LITE, schema)


def flash_structured(schema: Type[BaseModel]):
    """Flash, structured output. Use for the answer composer only."""
    return _structured_with_fallback(MODEL_FLASH, schema)


def mock_enabled() -> bool:
    """When LLM_MOCK=1 the graph skips all API calls (plumbing tests / no quota)."""
    return os.environ.get("LLM_MOCK", "").strip() in {"1", "true", "yes"}
