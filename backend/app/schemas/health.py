from pydantic import BaseModel, Field
from typing import Dict, Any

class HealthResponse(BaseModel):
    status: str
    bank_count: int
    app_name: str = "PhishShield"
    version: str = "0.1.0"
    environment: str = "production"
    services: Dict[str, Any] = Field(default_factory=dict)

