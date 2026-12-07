from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )
    app_env: Literal["development", "desktop", "production", "test"] = "development"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://tauri.localhost",
    ]
    ai_provider: Literal["gemini", "groq"] = "gemini"
    ai_fallback_providers: list[Literal["gemini", "groq"]] = Field(
        default_factory=list, max_length=1
    )
    wildlens_fallback_providers: list[Literal["gemini", "groq"]] = Field(
        default_factory=list, max_length=1
    )
    ai_provider_max_attempts: int = Field(default=2, ge=1, le=3)
    groq_api_key: SecretStr = Field(default=SecretStr(""), repr=False)
    groq_model: str = "openai/gpt-oss-20b"
    groq_vision_model: str = ""
    groq_fallback_models: list[str] = Field(default_factory=list, max_length=2)
    wildlens_provider: Literal["gemini", "groq"] = "gemini"
    groq_free_plan_confirmed: bool = False
    groq_timeout_seconds: int = Field(default=60, ge=1, le=60)
    groq_max_output_tokens: int = Field(default=4096, ge=128, le=8192)
    # Explicit authorization envelope for this finalization, shared by every SDK HTTP attempt.
    groq_request_limit: int = Field(default=10, ge=0, le=10)
    groq_budget_path: Path = (
        Path(__file__).resolve().parents[2] / ".local/groq-finalization.sqlite3"
    )

    gemini_api_key: SecretStr = Field(default=SecretStr(""), repr=False)
    gemini_model: str = Field(
        default="gemini-3.8-flash", pattern=r"^gemini-[a-z0-9.\-]+$", max_length=100
    )
    gemini_fallback_models: list[str] = Field(default_factory=list, max_length=4)
    gemini_max_attempts: int = Field(default=2, ge=1, le=5)
    gemini_backoff_initial_seconds: float = Field(default=0.5, ge=0, le=5)
    gemini_backoff_max_seconds: float = Field(default=4, ge=0, le=15)
    wildlens_model: str = Field(default="", pattern=r"^(gemini-[a-z0-9.\-]+)?$", max_length=100)
    wildlens_fallback_models: list[str] = Field(default_factory=list, max_length=4)
    gemini_timeout_seconds: int = Field(default=60, ge=1, le=60)
    gemini_max_output_tokens: int = Field(default=4096, ge=256, le=8192)
    ai_requests_per_minute: int = Field(default=6, ge=1, le=60)
    ai_requests_per_day: int = Field(default=50, ge=1, le=1000)
    ai_global_requests_per_minute: int = Field(default=30, ge=1, le=300)
    ai_global_requests_per_day: int = Field(default=200, ge=1, le=10000)
    ai_max_concurrent_requests: int = Field(default=2, ge=1, le=8)

    ticketmaster_api_key: SecretStr = Field(default=SecretStr(""), repr=False)
    seatgeek_client_id: SecretStr = Field(default=SecretStr(""), repr=False)
    events_provider: Literal["catalog", "ticketmaster", "seatgeek"] = "catalog"
    events_live_enabled: bool = False
    events_timeout_seconds: int = Field(default=20, ge=1, le=30)
    events_cache_ttl_seconds: int = Field(default=900, ge=30, le=900)
    events_retention_seconds: int = Field(default=86400, ge=900, le=86400)
    events_daily_budget: int = Field(default=1000, ge=1, le=4500)
    events_quota_path: Path = Path(__file__).resolve().parents[2] / ".local/events-quota.sqlite3"

    supabase_url: str = ""
    supabase_publishable_key: SecretStr = Field(default=SecretStr(""), repr=False)
    # Reserved only. No runtime client uses this administrative credential.
    supabase_secret_key: SecretStr = Field(default=SecretStr(""), repr=False)

    @field_validator("gemini_fallback_models", "wildlens_fallback_models")
    @classmethod
    def compatible_flash_models(cls, models: list[str]) -> list[str]:
        import re

        if any(
            not re.fullmatch(r"gemini-[a-z0-9.\-]{1,90}", name)
            or "flash" not in name
            or any(part in name for part in ("preview", "exp", "image", "audio", "tts", "live"))
            for name in models
        ):
            raise ValueError("Fallbacks must be stable text-capable Gemini Flash model IDs")
        return list(dict.fromkeys(models))

    @field_validator("cors_origins")
    @classmethod
    def exact_origins(cls, origins: list[str]) -> list[str]:
        for origin in origins:
            parsed = urlsplit(origin)
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.hostname
                or parsed.username
                or parsed.password
                or parsed.path
                or parsed.query
                or parsed.fragment
                or "*" in origin
                or not parsed.port
                and parsed.netloc.endswith(":")
            ):
                raise ValueError("CORS requires exact http(s) origins without paths or wildcards")
        return origins

    @model_validator(mode="after")
    def validate_environment(self) -> "Settings":
        if self.gemini_backoff_max_seconds < self.gemini_backoff_initial_seconds:
            raise ValueError("Backoff maximum must cover the initial delay")
        secret = self.supabase_secret_key.get_secret_value()
        if secret and not secret.startswith("sb_secret_"):
            raise ValueError("Administrative key must be a modern sb_secret_ key")
        key = self.supabase_publishable_key.get_secret_value()
        if bool(self.supabase_url) != bool(key):
            raise ValueError("Set both Supabase variables or leave both empty")
        if key and not key.startswith("sb_publishable_"):
            raise ValueError("Only a public sb_publishable_ key is permitted")
        if self.supabase_url:
            url = urlsplit(self.supabase_url)
            if (
                url.scheme != "https"
                or not url.hostname
                or url.username
                or url.password
                or url.path not in {"", "/"}
                or url.query
                or url.fragment
            ):
                raise ValueError("Supabase requires an HTTPS URL without credentials")
        if self.app_env == "production" and (
            not self.cors_origins or any(not x.startswith("https://") for x in self.cors_origins)
        ):
            raise ValueError("Production requires explicit HTTPS CORS origins")
        return self

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_publishable_key.get_secret_value())
