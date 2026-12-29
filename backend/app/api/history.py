from fastapi import APIRouter, Depends, Query, HTTPException, Header, status
from sqlalchemy.orm import Session
from sqlalchemy import desc
from typing import List, Optional, Dict, Any
from app.database import get_db
from app.models.scan import ScanRecord
from app.models.user import User, UserRole
from app.core.security import decode_access_token
from app.api.payments import _verify_bearer_token
from pydantic import BaseModel, ConfigDict
import datetime

router = APIRouter(prefix="/history", tags=["Scan History"])


class ScanItemResponse(BaseModel):
    id: int
    scan_type: str
    target_input: str
    risk_score: Optional[float] = None
    risk_level: str
    is_phishing: bool
    target_brand: Optional[str] = None
    is_brand_impersonation: bool = False
    impersonation_technique: Optional[str] = None
    reasons: Optional[List[str]] = None
    shap_features: Optional[List[Dict[str, Any]]] = None
    created_at: Optional[datetime.datetime] = None

    model_config = ConfigDict(from_attributes=True)


def get_authenticated_principal(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Authenticates either a backend Admin/Analyst JWT or a verified Firebase ID token.
    Returns {"uid": str, "is_admin": bool}.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to view server-side scan history.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = authorization[7:].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 1. Check backend HS256 JWT (Administrator / Analyst / Viewer)
    jwt_payload = decode_access_token(token)
    if jwt_payload and jwt_payload.get("sub"):
        user = db.query(User).filter(User.username == jwt_payload["sub"]).first()
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authenticated user no longer exists or is deactivated.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        return {
            "uid": f"admin:{user.id}",
            "is_admin": user.role == UserRole.ADMINISTRATOR,
        }

    # 2. Fall back to Firebase ID token verification
    decoded = _verify_bearer_token(authorization)
    fb_uid = (decoded.get("uid") or "").strip()
    if not fb_uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identity in sign-in token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return {"uid": fb_uid, "is_admin": False}


@router.get("", response_model=List[ScanItemResponse])
def get_scan_history(
    limit: int = Query(20, ge=1, le=200),
    scan_type: Optional[str] = Query(None, description="Filter by scan type ('url', 'sms', 'screenshot')"),
    risk_level: Optional[str] = Query(None, description="Filter by risk level"),
    search: Optional[str] = Query(None, description="Search term for target_input or target_brand"),
    principal: Dict[str, Any] = Depends(get_authenticated_principal),
    db: Session = Depends(get_db)
):
    """Retrieve recent scans scoped strictly to the authenticated user (global view for Administrator only)."""
    query = db.query(ScanRecord)
    if not principal.get("is_admin"):
        query = query.filter(ScanRecord.owner_uid == principal["uid"])

    if scan_type and scan_type.upper() != "ALL":
        query = query.filter(ScanRecord.scan_type == scan_type.lower())

    if risk_level and risk_level.upper() != "ALL":
        level_upper = risk_level.upper()
        if level_upper == "PHISHING":
            query = query.filter(
                (ScanRecord.is_phishing == True) | (ScanRecord.risk_level.in_(["CRITICAL", "HIGH"]))
            )
        elif level_upper == "SUSPICIOUS":
            query = query.filter(ScanRecord.risk_level.in_(["SUSPICIOUS", "MEDIUM"]))
        elif level_upper == "SAFE":
            query = query.filter(
                (ScanRecord.risk_level.in_(["SAFE", "LOW"])) & (ScanRecord.is_phishing == False)
            )
        elif level_upper == "INSUFFICIENT_EVIDENCE":
            query = query.filter(ScanRecord.risk_level == "INSUFFICIENT_EVIDENCE")
        else:
            query = query.filter(ScanRecord.risk_level == level_upper)

    if search and search.strip():
        s = f"%{search.strip().lower()}%"
        query = query.filter(
            ScanRecord.target_input.ilike(s) | ScanRecord.target_brand.ilike(s)
        )

    scans = query.order_by(desc(ScanRecord.created_at)).limit(limit).all()
    return scans


@router.get("/stats")
def get_scan_stats(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    """
    Summary metrics strictly scoped to the authenticated user.
    - Administrators receive global aggregate counts.
    - Signed-in users receive counts only for their own scans (owner_uid match).
    - Anonymous callers receive zeroed counts so other users' activity is never exposed.
    """
    if not authorization or not authorization.startswith("Bearer "):
        return {
            "total_scans": 0,
            "phishing_detected": 0,
            "brand_impersonations": 0,
            "safe_scans": 0,
            "scan_types": {"url": 0, "sms": 0, "screenshot": 0},
            "protection_status": "Active",
            "system_version": "0.1.0",
        }

    principal = get_authenticated_principal(authorization=authorization, db=db)
    base_query = db.query(ScanRecord)
    if not principal.get("is_admin"):
        base_query = base_query.filter(ScanRecord.owner_uid == principal["uid"])

    total = base_query.count()
    phishing_count = base_query.filter(
        (ScanRecord.is_phishing == True) | (ScanRecord.risk_level.in_(["CRITICAL", "HIGH"]))
    ).count()
    brand_impersonations = base_query.filter(ScanRecord.is_brand_impersonation == True).count()
    safe_count = base_query.filter(
        (ScanRecord.risk_level.in_(["SAFE", "LOW"])) & (ScanRecord.is_phishing == False)
    ).count()

    url_count = base_query.filter(ScanRecord.scan_type == "url").count()
    sms_count = base_query.filter(ScanRecord.scan_type == "sms").count()
    screenshot_count = base_query.filter(ScanRecord.scan_type == "screenshot").count()

    return {
        "total_scans": total,
        "phishing_detected": phishing_count,
        "brand_impersonations": brand_impersonations,
        "safe_scans": safe_count,
        "scan_types": {
            "url": url_count,
            "sms": sms_count,
            "screenshot": screenshot_count,
        },
        "protection_status": "Active",
        "system_version": "0.1.0"
    }


@router.get("/{record_id}", response_model=ScanItemResponse)
def get_scan_record_by_id(
    record_id: int,
    principal: Dict[str, Any] = Depends(get_authenticated_principal),
    db: Session = Depends(get_db),
):
    """Retrieve detailed scan audit dossier by ID (owner or Administrator only)."""
    query = db.query(ScanRecord).filter(ScanRecord.id == record_id)
    if not principal.get("is_admin"):
        query = query.filter(ScanRecord.owner_uid == principal["uid"])
    record = query.first()
    if not record:
        raise HTTPException(status_code=404, detail=f"Scan record #{record_id} not found.")
    return record
