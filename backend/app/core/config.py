from typing import Literal
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")
    app_env: Literal["development", "production", "test"] = "development"
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    supabase_url: str = ""
    supabase_publishable_key: SecretStr = SecretStr("")

    @field_validator("cors_origins")
    @classmethod
    def exact_origins(cls, origins: list[str]) -> list[str]:
        for origin in origins:
            parsed = urlsplit(origin)
            if (parsed.scheme not in {"http", "https"} or not parsed.hostname
                    or parsed.username or parsed.password or parsed.path or parsed.query
                    or parsed.fragment or "*" in origin):
                raise ValueError("CORS requires exact http(s) origins without paths or wildcards")
        return origins

    @model_validator(mode="after")
    def validate_environment(self) -> "Settings":
        key = self.supabase_publishable_key.get_secret_value()
        if bool(self.supabase_url) != bool(key):
            raise ValueError("Set both Supabase variables or leave both empty")
        if key and not key.startswith("sb_publishable_"):
            raise ValueError("Only a public sb_publishable_ key is permitted")
        if self.supabase_url:
            url = urlsplit(self.supabase_url)
            if url.scheme != "https" or not url.hostname or url.username or url.password:
                raise ValueError("Supabase requires an HTTPS URL without credentials")
        if self.app_env == "production" and (
            not self.cors_origins or any(not x.startswith("https://") for x in self.cors_origins)
        ):
            raise ValueError("Production requires explicit HTTPS CORS origins")
        return self

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_publishable_key.get_secret_value())
