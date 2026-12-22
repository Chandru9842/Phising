"""
FastAPI Router for PhishShield Screenshot Upload & Safe Processing
"""

import os
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, UploadFile, File, HTTPException, status, Depends, BackgroundTasks, Header
from sqlalchemy.orm import Session
import numpy as np
import cv2
import logging
from app.database import get_db, SessionLocal
from app.models.scan import ScanRecord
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


@router.post(
    "/upload",
    response_model=ScreenshotUploadResponse,
    status_code=status.HTTP_200_OK,
    summary="Upload & Safely Process Screenshot for Phishing Analysis"
)
async def upload_screenshot(
    file: UploadFile = File(..., description="Screenshot image file (PNG, JPEG, WEBP, max 5MB)")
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

    # 1. Check file extension
    ext = os.path.splitext(file.filename)[1].lower()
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
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Error reading uploaded file: {str(e)}"
        )
    finally:
        await file.close()

    # 4. Safe in-memory decoding and normalization
    try:
        metadata = process_screenshot_bytes(
            raw_bytes=raw_bytes,
            original_filename=file.filename,
            content_type=file.content_type or ""
        )
        return ScreenshotUploadResponse(**metadata)
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Image processing failed: {str(e)}"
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
    db: Session = Depends(get_db)
):
    """
    Lightweight threat intelligence endpoint for text extracted client-side
    via Tesseract.js in the user's browser. Avoids loading EasyOCR/PyTorch
    on the server so Render Free Tier (512 MB RAM) never OOM-restarts.
    """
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
async def get_ocr_queue_status():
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
    file: UploadFile = File(..., description="Screenshot image file (PNG, JPEG, WEBP, max 5MB)")
):
    """
    Asynchronous job endpoint:
    1. Validates upload signature and format in memory.
    2. Registers in-process background job with unique job_id.
    3. Queues background worker with bounded concurrency (MAX_CONCURRENT_OCR).
    4. Immediately returns HTTP 202 Accepted with tracking metadata.
    5. Zero permanent disk storage; decoded buffer wiped immediately after inference.
    """
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No filename provided in upload payload."
        )

    ext = os.path.splitext(file.filename)[1].lower()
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
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(ve))

    # Create job tracking record
    job = ocr_controller.create_job(filename=file.filename)

    # Dispatch to background task
    background_tasks.add_task(
        ocr_controller.execute_async_job,
        job_id=job.job_id,
        raw_bytes=raw_bytes,
        filename=file.filename,
        detected_format=detected_format,
        db_session_factory=SessionLocal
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
async def get_screenshot_job_status(job_id: str):
    """
    Retrieves status, progress, timestamps, and completed results for an async scan job.
    """
    job_info = ocr_controller.get_job(job_id)
    if not job_info:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Scan job with ID '{job_id}' not found or expired from cache."
        )
    return job_info
