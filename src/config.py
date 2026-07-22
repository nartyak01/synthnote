from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    app_name: str = "Synthnote"
    app_env: Literal["development", "production", "test"] = "development"
    app_port: int = Field(default=8000, ge=1, le=65535)
    app_host: str = "0.0.0.0"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    cors_origins: str = "http://localhost:3000"

    # LLM
    openai_api_key: str = ""
    model_name: str = "gpt-4o-mini"
    summary_model: str = "gemini/gemini-3.1-flash-lite"
    llm_temperature: float = Field(default=0.7, ge=0.0, le=2.0)

    # Database — Supabase Postgres (local dev + prod cùng project)
    database_url: str = ""
    supabase_url: str = ""
    supabase_service_key: str = ""

    # STT — remote Whisper service. Backend không chạy local Whisper.
    stt_service_url: str = "http://localhost:9090"
    stt_request_timeout: int = Field(default=600, ge=30, le=3600)

    # Summary — remote LLM service. Để trống = dùng stt_service_url.
    summary_service_url: str = ""
    summary_request_timeout: int = Field(default=300, ge=30, le=3600)

    embedding_model: str = "text-embedding-3-small"
    material_chunk_size: int = 800
    material_chunk_overlap: int = 100
    transcript_chunk_size: int = 800
    transcript_chunk_overlap: int = 100
    retrieval_top_k: int = Field(default=5, ge=1, le=20)
    max_rag_context_chars: int = Field(default=24000, ge=1000, le=100000)

@lru_cache
def get_settings() -> Settings:
    return Settings()
