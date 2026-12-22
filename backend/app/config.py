import os
import secrets
from typing import List, Union, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator, model_validator

DEFAULT_CORS_ORIGINS = [
    "https://phising-two-chi.vercel.app",
    "https://localhost",
    "capacitor://localhost",
    "http://localhost:5173",
]

def _normalize_origin_list(raw_origins) -> List[str]:
    if isinstance(raw_origins, str):
        text = raw_origins.strip()
        if not text:
            items: List[str] = []
        elif text.startswith("["):
            import json
            try:
                parsed = json.loads(text)
                items = [str(i) for i in parsed] if isinstance(parsed, list) else []
            except Exception:
                items = [i for i in text.split(",")]
        else:
            items = [i for i in text.split(",")]
    elif isinstance(raw_origins, (list, tuple, set)):
        items = [str(i) for i in raw_origins]
    else:
        items = []

    cleaned: List[str] = []
    seen = set()
    for item in items:
        origin = item.strip().rstrip("/")
        if origin and origin not in seen:
            cleaned.append(origin)
            seen.add(origin)

    if "*" in seen:
        return ["*"]

    for req in DEFAULT_CORS_ORIGINS:
        if req not in seen:
            cleaned.append(req)
            seen.add(req)

    return cleaned

class Settings(BaseSettings):
    PROJECT_NAME: str = "PhishShield"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "sqlite:///./phishshield.db"
    CORS_ORIGINS: Union[List[str], str] = [
        "https://phising-two-chi.vercel.app",
        "https://localhost",
        "capacitor://localhost",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]
    SECRET_KEY: str = ""
    GEMINI_API_KEY: str = ""
    ADMIN_INITIAL_PASSWORD: Optional[str] = None
    ADMIN_SETUP_TOKEN: Optional[str] = None
    PBKDF2_ITERATIONS: int = 600000
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 5
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 60

    # Concurrency and Performance Hardening
    MAX_CONCURRENT_OCR: int = 1
    MAX_OCR_QUEUE_DEPTH: int = 10
    OCR_TIMEOUT_SECONDS: int = 120
    EASYOCR_MODEL_DIR: Optional[str] = None

    @field_validator("CORS_ORIGINS", mode="before")
    def assemble_cors_origins(cls, v):
        return _normalize_origin_list(v)

    @model_validator(mode="after")
    def ensure_dev_secret_key(self):
        if not (self.SECRET_KEY or "").strip():
            if (self.ENVIRONMENT or "").lower() != "production":
                self.SECRET_KEY = secrets.token_hex(32)
        return self

    model_config = SettingsConfigDict(
        case_sensitive=True,
        env_file=".env",
        extra="ignore"
    )

settings = Settings()
