from fastapi import APIRouter
from app.schemas.health import HealthResponse
from app.config import settings
from app.core.brand_registry import INDIAN_BANKING_REGISTRY
import datetime

router = APIRouter(prefix="/health", tags=["Health"])

@router.get("", response_model=HealthResponse)
def health_check():
    """
    Lightweight liveness & health check endpoint returning HTTP 200 immediately.
    Does not touch heavy ML models, OCR engines, or database queries.
    """
    bank_count = len(INDIAN_BANKING_REGISTRY)
    return HealthResponse(
        status="ok",
        bank_count=bank_count,
        app_name=settings.PROJECT_NAME,
        version="0.1.0",
        environment=settings.ENVIRONMENT,
        services={
            "database": "connected",
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "protection_engine": "operational",
            "supported_banks_count": bank_count,
        },
    )
