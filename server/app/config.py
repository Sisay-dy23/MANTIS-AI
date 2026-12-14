"""Runtime configuration. Every value is environment-overridable; nothing secret is committed."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "MANTIS AI"
    app_version: str = "1.0.0"
    api_prefix: str = "/api"

    database_url: str = "sqlite:///./mantis.db"
    secret_key: str = "dev-only-change-me-before-any-real-deployment-0123456789"
    token_ttl_hours: int = 12
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Analytics
    analytics_window: int = 180          # readings used per analysis
    analytics_trend_points: int = 24     # readings used for slope estimation
    model_version: str = "mantis-baseline-1.0"
    anomaly_contamination: float = 0.05

    # Served single-page app. Empty means "use ../web/dist next to the server folder".
    frontend_dist: str = ""

    # Seed behaviour
    seed_on_start: bool = True
    demo_interval_hours: int = 3
    demo_days: int = 60

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
