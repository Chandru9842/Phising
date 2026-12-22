"""
PhishShield OCR Engine Compatibility Module

Server-side EasyOCR (PyTorch/TorchVision) has been retired to keep the backend
fast and well within 512 MB RAM limits (e.g., Render Free Tier).

Optical character recognition now runs client-side in the user's browser via
Tesseract.js so screenshot images never leave the device for OCR. Extracted text
is submitted as JSON to POST /api/v1/screenshot/analyze-text for URL, SMS,
bank-registry, and social-engineering phishing analysis.
"""

from typing import Dict, Any
import numpy as np

CLIENT_SIDE_OCR_MESSAGE = (
    "Server-side OCR (EasyOCR) is disabled to stay within memory limits. "
    "Extract text client-side using Tesseract.js and submit it to "
    "POST /api/v1/screenshot/analyze-text."
)


def get_ocr_reader():
    """Disabled: OCR now executes client-side via Tesseract.js."""
    raise RuntimeError(CLIENT_SIDE_OCR_MESSAGE)


def extract_text_from_image(
    image: np.ndarray,
    filename: str = "",
    detected_format: str = "PNG"
) -> Dict[str, Any]:
    """Disabled: OCR now executes client-side via Tesseract.js."""
    raise RuntimeError(CLIENT_SIDE_OCR_MESSAGE)

