import hashlib
import hmac
import json
import logging
import os
import re
import time
from typing import Optional

from fastapi import APIRouter, Header, HTTPException, status
from pydantic import BaseModel, Field

logger = logging.getLogger("phishshield.payments")

router = APIRouter(prefix="/payments", tags=["Payments"])

DEFAULT_SCREENSHOT_PRICE_INR = 250
DEFAULT_FIRESTORE_DATABASE_ID = "ai-studio-phising-f6dd2ad0-0ead-40de-bcea-b36cdf114768"
UID_PATTERN = re.compile(r"^[a-zA-Z0-9_\-]{1,128}$")
ID_PATTERN = re.compile(r"^[a-zA-Z0-9_\-]{4,128}$")
SIGNATURE_PATTERN = re.compile(r"^[a-fA-F0-9]{64}$")

_firebase_app = None
_firestore_client = None


class CreateOrderRequest(BaseModel):
    uid: str = Field(..., min_length=1, max_length=128)
    email: Optional[str] = Field(default="", max_length=254)


class CreateOrderResponse(BaseModel):
    order_id: str
    amount: int
    currency: str
    key_id: str


class VerifyPaymentRequest(BaseModel):
    uid: str = Field(..., min_length=1, max_length=128)
    razorpay_order_id: str = Field(..., min_length=4, max_length=128)
    razorpay_payment_id: str = Field(..., min_length=4, max_length=128)
    razorpay_signature: str = Field(..., min_length=32, max_length=256)


class VerifyPaymentResponse(BaseModel):
    is_paid: bool
    uid: str
    razorpay_order_id: str
    razorpay_payment_id: str


def _get_razorpay_credentials():
    key_id = (os.getenv("RAZORPAY_KEY_ID") or "").strip()
    key_secret = (os.getenv("RAZORPAY_KEY_SECRET") or "").strip()
    return key_id, key_secret


def _get_razorpay_client():
    key_id, key_secret = _get_razorpay_credentials()
    if not key_id or not key_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment gateway is not configured on the server.",
        )
    try:
        import razorpay
    except ImportError as exc:
        logger.error("razorpay SDK is not installed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Razorpay SDK is unavailable on the server.",
        )
    return razorpay.Client(auth=(key_id, key_secret)), key_id, key_secret


def _init_firebase_admin():
    global _firebase_app, _firestore_client
    if _firestore_client is not None:
        return _firebase_app, _firestore_client

    try:
        import firebase_admin
        from firebase_admin import credentials, firestore
    except ImportError as exc:
        logger.error("firebase-admin SDK is not installed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Admin SDK is unavailable on the server.",
        )

    if not firebase_admin._apps:
        sa_json = (os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON") or "").strip()
        cred_path = (
            os.getenv("FIREBASE_CREDENTIALS_PATH")
            or os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
            or ""
        ).strip()
        project_id = (os.getenv("FIREBASE_PROJECT_ID") or "").strip() or None
        options = {"projectId": project_id} if project_id else None

        try:
            if sa_json:
                cred_dict = json.loads(sa_json)
                if not isinstance(cred_dict, dict):
                    raise ValueError("FIREBASE_SERVICE_ACCOUNT_JSON must be a JSON object.")
                if isinstance(cred_dict.get("private_key"), str):
                    cred_dict["private_key"] = cred_dict["private_key"].replace("\\n", "\n")
                cred = credentials.Certificate(cred_dict)
                _firebase_app = firebase_admin.initialize_app(cred, options)
            elif cred_path:
                cred = credentials.Certificate(cred_path)
                _firebase_app = firebase_admin.initialize_app(cred, options)
            else:
                _firebase_app = firebase_admin.initialize_app(options=options)
        except Exception as exc:
            logger.error("Failed to initialize Firebase Admin SDK: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Firebase Admin credentials are not properly configured on the server.",
            )
    else:
        _firebase_app = firebase_admin.get_app()

    db_id = (os.getenv("FIRESTORE_DATABASE_ID") or DEFAULT_FIRESTORE_DATABASE_ID).strip()
    try:
        if db_id and db_id != "(default)":
            _firestore_client = firestore.client(app=_firebase_app, database_id=db_id)
        else:
            _firestore_client = firestore.client(app=_firebase_app)
    except TypeError:
        _firestore_client = firestore.client(app=_firebase_app)
    except Exception as exc:
        logger.error("Failed to create Firestore client: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to connect to Firestore from the server.",
        )

    return _firebase_app, _firestore_client


def _verify_id_token_with_skew(fb_auth, token: str, app_instance):
    try:
        return fb_auth.verify_id_token(token, app=app_instance, clock_skew_seconds=60)
    except TypeError:
        # Older firebase-admin versions do not accept clock_skew_seconds.
        return fb_auth.verify_id_token(token, app=app_instance)


def _verify_optional_bearer_uid(authorization: Optional[str], expected_uid: str) -> None:
    if not authorization:
        return
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Authorization header format.",
        )
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Firebase ID token.",
        )
    app_instance, _ = _init_firebase_admin()
    project_id = getattr(app_instance, "project_id", None) or "unknown"
    try:
        from firebase_admin import auth as fb_auth
    except ImportError as exc:
        logger.error("firebase_admin.auth is unavailable: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication verification service is unavailable on the server.",
        )

    expired_err = getattr(fb_auth, "ExpiredIdTokenError", ())
    revoked_err = getattr(fb_auth, "RevokedIdTokenError", ())
    cert_err = getattr(fb_auth, "CertificateFetchError", ())
    invalid_err = getattr(fb_auth, "InvalidIdTokenError", ())

    try:
        decoded = _verify_id_token_with_skew(fb_auth, token, app_instance)
    except expired_err as exc:
        logger.warning("Firebase ID token expired (project=%s): %s", project_id, exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your sign-in session expired. Please try again or sign out and sign back in.",
        )
    except revoked_err as exc:
        logger.warning("Firebase ID token revoked (project=%s): %s", project_id, exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your sign-in session was revoked. Please sign out and sign back in.",
        )
    except cert_err as exc:
        logger.error("Firebase public certificate fetch failed (project=%s): %s", project_id, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify sign-in session right now. Please try again shortly.",
        )
    except invalid_err as exc:
        msg = str(exc)
        msg_lower = msg.lower()
        logger.warning("Firebase ID token invalid (project=%s): %s", project_id, msg)
        if any(marker in msg_lower for marker in ("aud", "audience", "iss", "issuer", "project")):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Account verification failed: backend Firebase project configuration does not match the sign-in project.",
            )
        if "used too early" in msg_lower:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Server clock skew rejected your sign-in token. Please try again in a moment.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired sign-in session. Please sign in again.",
        )
    except ValueError as exc:
        logger.error("Firebase Admin auth misconfiguration (project=%s): %s", project_id, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Admin credentials or project ID are not properly configured on the server.",
        )
    except Exception as exc:
        logger.error(
            "Unexpected error verifying Firebase ID token (project=%s, type=%s): %s",
            project_id,
            type(exc).__name__,
            exc,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify sign-in session right now. Please try again shortly.",
        )

    if decoded.get("uid") != expected_uid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authenticated account does not match the requested user.",
        )


def _get_live_screenshot_price_inr(db) -> int:
    try:
        doc = db.collection("config").document("pricing").get()
        if doc.exists:
            data = doc.to_dict() or {}
            raw_price = data.get("screenshot_price_inr")
            if isinstance(raw_price, bool):
                return DEFAULT_SCREENSHOT_PRICE_INR
            price = int(round(float(raw_price)))
            if 1 <= price <= 100000:
                return price
    except Exception as exc:
        logger.warning("Could not read config/pricing from Firestore; using default INR %d: %s", DEFAULT_SCREENSHOT_PRICE_INR, exc)
    return DEFAULT_SCREENSHOT_PRICE_INR


def _compute_razorpay_signature(order_id: str, payment_id: str, key_secret: str) -> str:
    payload = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(key_secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


@router.post("/create-order", response_model=CreateOrderResponse)
def create_order(
    payload: CreateOrderRequest,
    authorization: Optional[str] = Header(default=None),
):
    uid = payload.uid.strip()
    if not UID_PATTERN.match(uid):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid user identifier.",
        )

    _verify_optional_bearer_uid(authorization, uid)

    rzp_client, key_id, _ = _get_razorpay_client()

    price_inr = DEFAULT_SCREENSHOT_PRICE_INR
    try:
        _, db = _init_firebase_admin()
        price_inr = _get_live_screenshot_price_inr(db)
    except HTTPException:
        logger.warning("Firebase Admin unavailable during create-order; falling back to default price INR %d.", DEFAULT_SCREENSHOT_PRICE_INR)

    amount_paise = price_inr * 100
    receipt = f"ps_{uid[:18]}_{int(time.time())}"[:40]
    email = (payload.email or "").strip()[:254]

    try:
        order = rzp_client.order.create(
            {
                "amount": amount_paise,
                "currency": "INR",
                "receipt": receipt,
                "payment_capture": 1,
                "notes": {
                    "uid": uid,
                    "email": email,
                    "feature": "screenshot_scanner",
                },
            }
        )
    except Exception as exc:
        logger.error("Razorpay order creation failed for uid=%s: %s", uid, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to create payment order right now. Please try again.",
        )

    return CreateOrderResponse(
        order_id=order["id"],
        amount=int(order["amount"]),
        currency=str(order.get("currency", "INR")),
        key_id=key_id,
    )


@router.post("/verify", response_model=VerifyPaymentResponse)
def verify_payment(
    payload: VerifyPaymentRequest,
    authorization: Optional[str] = Header(default=None),
):
    uid = payload.uid.strip()
    order_id = payload.razorpay_order_id.strip()
    payment_id = payload.razorpay_payment_id.strip()
    signature = payload.razorpay_signature.strip()

    if not UID_PATTERN.match(uid):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid user identifier.",
        )
    if not ID_PATTERN.match(order_id) or not ID_PATTERN.match(payment_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Razorpay order or payment ID format.",
        )
    if not SIGNATURE_PATTERN.match(signature):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment signature.",
        )

    _, key_secret = _get_razorpay_credentials()
    if not key_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment gateway secret is not configured on the server.",
        )

    expected_signature = _compute_razorpay_signature(order_id, payment_id, key_secret)
    if not hmac.compare_digest(expected_signature, signature.lower()):
        logger.warning("Rejected invalid Razorpay signature for uid=%s order=%s", uid, order_id)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment verification failed: invalid signature.",
        )

    _verify_optional_bearer_uid(authorization, uid)

    _, db = _init_firebase_admin()
    try:
        from firebase_admin import firestore

        user_ref = db.collection("users").document(uid)
        user_ref.set(
            {
                "uid": uid,
                "is_paid": True,
                "razorpay_order_id": order_id,
                "razorpay_payment_id": payment_id,
                "paid_at": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
    except Exception as exc:
        logger.error("Failed to update Firestore paid status for uid=%s: %s", uid, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Payment verified, but we could not update your account status. Please contact support with your payment ID.",
        )

    return VerifyPaymentResponse(
        is_paid=True,
        uid=uid,
        razorpay_order_id=order_id,
        razorpay_payment_id=payment_id,
    )
