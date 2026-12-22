"""
FastAPI Router for PhishShield Screenshot Upload & Safe Processing
"""

import os
import struct
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, UploadFile, File, HTTPException, status, Depends, BackgroundTasks, Header
from sqlalchemy.orm import Session
import logging
from app.database import get_db, SessionLocal
from app.models.scan import ScanRecord
from app.models.user import User, UserRole
from app.schemas.screenshot import (
    ScreenshotUploadResponse,
    ScreenshotOCRResponse,
    ScreenshotThreatAnalysisResponse,
    ScreenshotTextAnalysisRequest,
)
from app.core.ocr_engine import CLIENT_SIDE_OCR_MESSAGE
from app.core.screenshot_threat_service import analyze_screenshot_text
from app.core.ocr_queue import ocr_controller, JobStatus
from app.core.localization import normalize_language_code
from app.core.security import decode_access_token
from app.api.payments import require_paid_user
from app.core.screenshot_processor import (
    process_screenshot_bytes,
    validate_magic_bytes,
    ALLOWED_EXTENSIONS,
    ALLOWED_MIME_TYPES,
    MAX_FILE_SIZE_BYTES,
    MAX_IMAGE_WIDTH,
    MAX_IMAGE_HEIGHT,
    MAX_PIXELS
)

logger = logging.getLogger("phishshield.api.screenshot")

router = APIRouter(prefix="/screenshot", tags=["Screenshot Processing"])


def _inspect_image_dimensions(raw_bytes: bytes, detected_format: str) -> Optional[tuple[int, int]]:
    """
    Lightweight pure-Python header parser to inspect image dimensions BEFORE
    calling cv2.imdecode, preventing decompression-bomb memory spikes.
    Returns (width, height) if parsed, or None if format variant is unrecognized.
    """
    n = len(raw_bytes)
    if detected_format == "PNG" and n >= 24:
        # PNG IHDR chunk starts at byte 16: width (4B BE), height (4B BE)
        width, height = struct.unpack(">II", raw_bytes[16:24])
        return width, height

    if detected_format == "JPEG" and n >= 4:
        idx = 2
        sof_markers = {
            0xC0, 0xC1, 0xC2, 0xC3,
            0xC5, 0xC6, 0xC7,
            0xC9, 0xCA, 0xCB,
            0xCD, 0xCE, 0xCF,
        }
        while idx < n - 1:
            if raw_bytes[idx] != 0xFF:
                idx += 1
                continue
            while idx < n and raw_bytes[idx] == 0xFF:
                idx += 1
            if idx >= n:
                break
            marker = raw_bytes[idx]
            idx += 1
            if marker in (0xD8, 0xD9) or (0xD0 <= marker <= 0xD7) or marker == 0x01:
                continue
            if idx + 2 > n:
                break
            seg_len = struct.unpack(">H", raw_bytes[idx:idx + 2])[0]
            if seg_len < 2 or idx + seg_len > n:
                break
            if marker in sof_markers and seg_len >= 7:
                height, width = struct.unpack(">HH", raw_bytes[idx + 3:idx + 7])
                return width, height
            idx += seg_len

    if detected_format == "WEBP" and n >= 30:
        chunk_type = raw_bytes[12:16]
        if chunk_type == b"VP8X" and n >= 30:
            width = 1 + int.from_bytes(raw_bytes[24:27], "little")
            height = 1 + int.from_bytes(raw_bytes[27:30], "little")
            return width, height
        if chunk_type == b"VP8L" and n >= 25:
            b0, b1, b2, b3 = raw_bytes[21:25]
            width = 1 + (((b1 & 0x3F) << 8) | b0)
            height = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
            return width, height
        if chunk_type == b"VP8 " and n >= 30 and raw_bytes[23:26] == b"\x9d\x01\x2a":
            width = struct.unpack("<H", raw_bytes[26:28])[0] & 0x3FFF
            height = struct.unpack("<H", raw_bytes[28:30])[0] & 0x3FFF
            return width, height

    return None


def _validate_image_header_dimensions(raw_bytes: bytes, detected_format: str) -> None:
    dims = _inspect_image_dimensions(raw_bytes, detected_format)
    if not dims:
        raise ValueError("Unable to verify image dimensions safely.")
    width, height = dims
    if width <= 0 or height <= 0:
        raise ValueError("Invalid image dimensions detected.")
    if width > MAX_IMAGE_WIDTH or height > MAX_IMAGE_HEIGHT:
        raise ValueError(
            f"Image dimensions ({width}x{height}) exceed maximum allowed limit ({MAX_IMAGE_WIDTH}x{MAX_IMAGE_HEIGHT})."
        )
    if width * height > MAX_PIXELS:
        raise ValueError(
            f"Image pixel count exceeds maximum allowed limit ({MAX_PIXELS // 1_000_000} MP)."
        )


def _require_paid_user_or_admin(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
        jwt_payload = decode_access_token(token)
        if jwt_payload and jwt_payload.get("sub"):
            user = db.query(User).filter(User.username == jwt_payload["sub"]).first()
            if user and user.is_active and user.role == UserRole.ADMINISTRATOR:
                return {"uid": f"admin:{user.id}", "is_admin": True}
    decoded = require_paid_user(authorization=authorization)
    return {"uid": (decoded.get("uid") or "").strip(), "is_admin": False}


@router.post(
    "/upload",
    response_model=ScreenshotUploadResponse,
    status_code=status.HTTP_200_OK,
    summary="Upload & Safely Process Screenshot for Phishing Analysis"
)
async def upload_screenshot(
    file: UploadFile = File(..., description="Screenshot image file (PNG, JPEG, WEBP, max 5MB)"),
    _paid_user: dict = Depends(require_paid_user),
):
    """
    Accepts screenshot image files (PNG, JPEG/JPG, WEBP) up to 5MB.
    Safely validates file signature (magic bytes), dimensions, decompression bomb risks,
    and performs in-memory OpenCV normalization without permanent disk storage.
    """
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No filename provided in upload payload."
        )

    safe_filename = os.path.basename(file.filename.strip()) or "screenshot.png"
    safe_filename = safe_filename[:255]

    # 1. Check file extension
    ext = os.path.splitext(safe_filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Only PNG, JPEG/JPG, and WEBP are accepted."
        )

    # 2. Check client declared content-type if provided
    if file.content_type and file.content_type.lower() not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported MIME type '{file.content_type}'. Must be image/png, image/jpeg, or image/webp."
        )

    # 3. Read bytes with streaming chunk protection
    try:
        contents = bytearray()
        chunk_size = 64 * 1024  # 64 KB
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            contents.extend(chunk)
            if len(contents) > MAX_FILE_SIZE_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"File exceeds maximum upload limit of 5.0 MB ({MAX_FILE_SIZE_BYTES} bytes)."
                )

        raw_bytes = bytes(contents)
    except HTTPException:
        raise
    except Exception as e:
        logger.warning(f"Error reading uploaded screenshot file: {e}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Error reading uploaded file. Please try again."
        )
    finally:
        await file.close()

    # 4. Safe in-memory decoding and normalization
    try:
        metadata = process_screenshot_bytes(
            raw_bytes=raw_bytes,
            original_filename=safe_filename,
            content_type=file.content_type or ""
        )
        return ScreenshotUploadResponse(**metadata)
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(f"Screenshot image processing failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Image processing failed. Please try again."
        )


@router.post(
    "/analyze-text",
    response_model=ScreenshotThreatAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Analyze Client-Side OCR Text for Phishing Threats"
)
async def analyze_screenshot_text_endpoint(
    payload: ScreenshotTextAnalysisRequest,
    accept_language: Optional[str] = Header(None, alias="Accept-Language"),
    paid_user: dict = Depends(require_paid_user),
    db: Session = Depends(get_db)
):
    """
    Lightweight threat intelligence endpoint for text extracted client-side
    via Tesseract.js in the user's browser. Avoids loading EasyOCR/PyTorch
    on the server so Render Free Tier (512 MB RAM) never OOM-restarts.
    """
    owner_uid = (paid_user.get("uid") or "").strip() or None
    safe_filename = os.path.basename((payload.filename or "screenshot.png").strip()) or "screenshot.png"
    safe_filename = safe_filename[:255]

    blocks = [
        {
            "text": block.text,
            "confidence": float(block.confidence),
            "bounding_box": block.bounding_box,
        }
        for block in (payload.text_blocks or [])
        if block.text and block.text.strip()
    ]

    try:
        threat_report = analyze_screenshot_text(
            extracted_text=payload.extracted_text or "",
            text_blocks=blocks,
            filename=safe_filename,
            detected_format=payload.detected_format,
            image_width=payload.image_width,
            image_height=payload.image_height,
            ocr_engine=payload.ocr_engine or "Tesseract.js (Client-Side)",
            language="en",
            ocr_processing_time_ms=payload.ocr_processing_time_ms,
        )

        # Persist audit record to SQLite database (non-blocking best effort)
        try:
            assessment = threat_report.get("screenshot_assessment", {})
            r_score = assessment.get("risk_score")
            r_level = assessment.get("risk_level", "SAFE")
            is_phish = bool(r_level in ["CRITICAL", "HIGH", "DANGEROUS"])

            brands = threat_report.get("bank_brand_evidence", [])
            has_mismatch = any(b.get("domain_mismatch_detected") for b in brands)
            primary_brand = brands[0].get("brand_name") if brands else None

            top_shap = []
            for u in threat_report.get("extracted_urls", []):
                u_res = u.get("url_scan_result") or {}
                s_exp = u_res.get("shap_explanation") or {}
                if s_exp.get("top_positive_contributors"):
                    top_shap = [
                        {"name": c.get("feature_name"), "shap": c.get("shap_value"), "dir": c.get("direction")}
                        for c in s_exp.get("top_positive_contributors", [])[:3]
                    ]
                    break

            record = ScanRecord(
                owner_uid=owner_uid,
                scan_type="screenshot",
                target_input=safe_filename,
                risk_score=float(r_score) if r_score is not None else None,
                risk_level=r_level,
                is_phishing=is_phish,
                is_brand_impersonation=has_mismatch,
                target_brand=primary_brand,
                impersonation_technique="screenshot_brand_mismatch" if has_mismatch else None,
                reasons=assessment.get("reasons", []),
                shap_features=top_shap
            )
            db.add(record)
            db.commit()
        except Exception as db_err:
            logger.warning(f"Failed to persist screenshot scan record to database: {db_err}")
            db.rollback()

        lang = normalize_language_code(accept_language)
        threat_report["language"] = lang
        threat_report["ocr_engine_language"] = "en"

        return ScreenshotThreatAnalysisResponse(**threat_report)
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(f"Screenshot text threat analysis failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Threat intelligence analysis failed. Please try again."
        )


@router.post(
    "/ocr",
    response_model=ScreenshotOCRResponse,
    status_code=status.HTTP_501_NOT_IMPLEMENTED,
    summary="[Retired] Server-Side OCR (Use Client-Side Tesseract.js)"
)
async def ocr_screenshot(
    file: UploadFile = File(..., description="Screenshot image file (PNG, JPEG, WEBP, max 5MB)")
):
    await file.close()
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=CLIENT_SIDE_OCR_MESSAGE,
    )


@router.post(
    "/analyze",
    response_model=ScreenshotThreatAnalysisResponse,
    status_code=status.HTTP_501_NOT_IMPLEMENTED,
    summary="[Retired] Server-Side EasyOCR Analysis (Use /analyze-text with Tesseract.js)"
)
async def analyze_screenshot_endpoint(
    file: UploadFile = File(..., description="Screenshot image file (PNG, JPEG, WEBP, max 5MB)"),
):
    await file.close()
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=CLIENT_SIDE_OCR_MESSAGE,
    )


@router.get(
    "/queue/status",
    summary="OCR Processing Queue & Concurrency Telemetry"
)
async def get_ocr_queue_status(
    _principal: dict = Depends(_require_paid_user_or_admin),
):
    """
    Returns live concurrency, queue depth, and active scan telemetry for OCR processing.
    """
    return {
        "status": "healthy",
        "telemetry": ocr_controller.get_stats()
    }


@router.post(
    "/analyze/async",
    status_code=status.HTTP_202_ACCEPTED,
    summary="Asynchronous Screenshot Phishing Threat Intelligence Analysis"
)
async def analyze_screenshot_async_endpoint(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(..., description="Screenshot image file (PNG, JPEG, WEBP, max 5MB)"),
    paid_user: dict = Depends(require_paid_user),
):
    """
    Asynchronous job endpoint:
    1. Validates upload signature, format, and image header dimensions in memory.
    2. Registers in-process background job with unique job_id bound to owner_uid.
    3. Queues background worker with bounded concurrency (MAX_CONCURRENT_OCR).
    4. Immediately returns HTTP 202 Accepted with tracking metadata.
    5. Zero permanent disk storage; decoded buffer wiped immediately after inference.
    """
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No filename provided in upload payload."
        )

    safe_filename = os.path.basename(file.filename.strip()) or "screenshot.png"
    safe_filename = safe_filename[:255]

    ext = os.path.splitext(safe_filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Only PNG, JPEG/JPG, and WEBP are accepted."
        )

    if file.content_type and file.content_type.lower() not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported MIME type '{file.content_type}'. Must be image/png, image/jpeg, or image/webp."
        )

    try:
        contents = bytearray()
        chunk_size = 64 * 1024
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            contents.extend(chunk)
            if len(contents) > MAX_FILE_SIZE_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"File exceeds maximum upload limit of 5.0 MB ({MAX_FILE_SIZE_BYTES} bytes)."
                )
        raw_bytes = bytes(contents)
    finally:
        await file.close()

    try:
        detected_format = validate_magic_bytes(raw_bytes)
        _validate_image_header_dimensions(raw_bytes, detected_format)
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(ve))

    owner_uid = (paid_user.get("uid") or "").strip() or None
    # Create job tracking record bound to owner_uid
    job = ocr_controller.create_job(filename=safe_filename, owner_uid=owner_uid)

    # Dispatch to background task
    background_tasks.add_task(
        ocr_controller.execute_async_job,
        job_id=job.job_id,
        raw_bytes=raw_bytes,
        filename=safe_filename,
        detected_format=detected_format,
        db_session_factory=SessionLocal,
        owner_uid=owner_uid,
    )

    return {
        "job_id": job.job_id,
        "filename": job.filename,
        "status": job.status.value,
        "created_at": job.created_at,
        "poll_url": f"/api/v1/screenshot/jobs/{job.job_id}",
        "message": "Screenshot analysis job accepted and queued for execution."
    }


@router.get(
    "/jobs/{job_id}",
    summary="Retrieve Asynchronous Screenshot Scan Job Status & Threat Dossier"
)
async def get_screenshot_job_status(
    job_id: str,
    principal: dict = Depends(_require_paid_user_or_admin),
):
    """
    Retrieves status, progress, timestamps, and completed results for an async scan job.
    Restricted to the job owner or an Administrator.
    """
    job_info = ocr_controller.get_job(job_id)
    if not job_info:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Scan job with ID '{job_id}' not found or expired from cache."
        )
    job_owner = ocr_controller.get_job_owner(job_id)
    if not principal.get("is_admin") and job_owner != principal.get("uid"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this scan job."
        )
    return job_info
