from fastapi import APIRouter
from app.schemas.health import HealthResponse
from app.core.brand_registry import INDIAN_BANKING_REGISTRY

router = APIRouter(prefix="/health", tags=["Health"])

@router.get("", response_model=HealthResponse)
def health_check():
    """
    Lightweight health check endpoint returning HTTP 200 immediately.
    Does not touch heavy ML models, OCR engines, or database queries.
    """
    return HealthResponse(
        status="ok",
        bank_count=len(INDIAN_BANKING_REGISTRY),
    )
