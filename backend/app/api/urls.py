"""
PhishShield URL Scanning and Model Diagnostics API Endpoints
"""

import logging
from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from typing import Dict, Any, Optional

from app.database import get_db
from app.models.scan import ScanRecord
from app.models.user import User
from app.ml.predict import scan_url_full, get_classifier
from app.schemas.url_scan import URLScanRequest, URLScanResponse
from app.core.localization import normalize_language_code, localize_unified_risk_assessment
from app.core.security import decode_access_token
from app.api.payments import _verify_bearer_token

logger = logging.getLogger("phishshield.api.urls")

router = APIRouter(prefix="/urls", tags=["URL Scanner"])


def _resolve_optional_owner_uid(authorization: Optional[str], db: Session) -> Optional[str]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization[7:].strip()
    if not token:
        return None
    jwt_payload = decode_access_token(token)
    if jwt_payload and jwt_payload.get("sub"):
        user = db.query(User).filter(User.username == jwt_payload["sub"]).first()
        if user and user.is_active:
            return f"admin:{user.id}"
    try:
        decoded = _verify_bearer_token(authorization)
        return (decoded.get("uid") or "").strip() or None
    except HTTPException:
        return None


@router.post("/scan", response_model=URLScanResponse)
def scan_url(
    payload: URLScanRequest,
    accept_language: Optional[str] = Header(None, alias="Accept-Language"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: Session = Depends(get_db)
):
    """
    Performs comprehensive Machine Learning and Brand-Aware cybersecurity scanning:
    1. Extracts 26 lexical, structural, and brand features.
    2. Evaluates via trained Random Forest model.
    3. Runs Indian Banking Brand Impersonation and Typosquatting checks.
    4. Computes SHAP TreeExplainer feature attributions for explainability.
    5. Calibrates unified Zero-Trust risk score and actionable user recommendations.
    6. Persists audit record to database (scoped to owner_uid if signed in).
    """
    raw_url = payload.url.strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="URL cannot be empty.")

    try:
        result = scan_url_full(raw_url)
    except FileNotFoundError as e:
        logger.error(f"Prediction failed (missing model): {e}")
        raise HTTPException(status_code=503, detail="URL scanning model is temporarily unavailable.")
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error during URL scan: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal scan failure. Please try again.")

    owner_uid = _resolve_optional_owner_uid(authorization, db)

    # Persist scan to SQLite database for audit trail
    try:
        brand_data = result.get("brand_analysis", {})
        risk_data = result.get("risk_assessment", {})
        shap_data = result.get("shap_explanation", {})

        top_shap_summary = [
            {"name": c["feature_name"], "shap": c["shap_value"], "dir": c["direction"]}
            for c in shap_data.get("top_positive_contributors", [])[:3]
        ]

        record = ScanRecord(
            owner_uid=owner_uid,
            scan_type="url",
            target_input=raw_url,
            risk_score=result["risk_score"],
            risk_level=result["risk_level"],
            is_phishing=result["is_phishing"],
            is_brand_impersonation=brand_data.get("impersonation_suspected", False),
            target_brand=brand_data.get("detected_brand"),
            impersonation_technique=brand_data.get("match_type"),
            reasons=risk_data.get("reasons", []),
            shap_features=top_shap_summary,
        )
        db.add(record)
        db.commit()
    except Exception as db_err:
        logger.warning(f"Failed to persist scan record to database: {db_err}")
        db.rollback()

    # Localize risk assessment if Accept-Language header is specified
    lang = normalize_language_code(accept_language)
    if "risk_assessment" in result and result["risk_assessment"]:
        localize_unified_risk_assessment(result["risk_assessment"], lang=lang)

    return result


@router.get("/model-info")
def get_model_diagnostics():
    """Returns trained Random Forest model metadata and evaluation metrics."""
    try:
        classifier = get_classifier()
        return {
            "status": "ready",
            "metadata": classifier.metadata,
        }
    except FileNotFoundError as e:
        logger.error(f"URL model diagnostics unavailable: {e}")
        return {
            "status": "not_trained",
            "message": "URL scanning model is currently unavailable.",
        }
    except Exception as e:
        logger.error(f"Failed to load URL model for diagnostics: {e}", exc_info=True)
        raise HTTPException(
            status_code=503,
            detail="URL scanning model is temporarily unavailable.",
        )
