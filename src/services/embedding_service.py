"""Shared OpenAI embedding helpers for index and retrieval."""

from __future__ import annotations

from langchain_openai import OpenAIEmbeddings

from src.config import get_settings


def _require_api_key() -> None:
    if not get_settings().openai_api_key:
        raise RuntimeError("OPENAI_API_KEY chưa được cấu hình — không thể embed.")


def get_embeddings_client() -> OpenAIEmbeddings:
    settings = get_settings()
    _require_api_key()
    return OpenAIEmbeddings(
        model=settings.embedding_model,
        api_key=settings.openai_api_key,
    )


def embed_query(text: str) -> list[float]:
    return get_embeddings_client().embed_query(text.strip())


def embed_documents(texts: list[str]) -> list[list[float]]:
    return get_embeddings_client().embed_documents(texts)


def embedding_to_pgvector(values: list[float]) -> str:
    return "[" + ",".join(str(v) for v in values) + "]"
