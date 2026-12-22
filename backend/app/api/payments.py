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

DEFAULT_PAYMENT_AMOUNT_PAISE = 25000  # ₹250.00
DEFAULT_FIRESTORE_DATABASE_ID = "(default)"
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
    email: Optional[str] = Field(default="", max_length=254)


class VerifyPaymentResponse(BaseModel):
    is_paid: bool
    unlocked: bool
    uid: str
    razorpay_order_id: str
    razorpay_payment_id: str


class PaymentStatusResponse(BaseModel):
    is_paid: bool
    unlocked: bool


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


def _normalize_email(raw: Optional[str]) -> str:
    if not isinstance(raw, str):
        return ""
    return raw.strip().lower()[:254]


def _is_record_unlocked(data: Optional[dict]) -> bool:
    if not isinstance(data, dict):
        return False
    return data.get("unlocked") is True or data.get("is_paid") is True


def _query_users_by_email(db, email_value: str):
    users_col = db.collection("users")
    try:
        from google.cloud.firestore_v1.base_query import FieldFilter

        return users_col.where(filter=FieldFilter("email", "==", email_value)).limit(10).stream()
    except ImportError:
        return users_col.where("email", "==", email_value).limit(10).stream()


def _query_users_by_field(db, field_name: str, value: str):
    users_col = db.collection("users")
    try:
        from google.cloud.firestore_v1.base_query import FieldFilter

        return users_col.where(filter=FieldFilter(field_name, "==", value)).limit(5).stream()
    except ImportError:
        return users_col.where(field_name, "==", value).limit(5).stream()


def _is_user_unlocked_in_firestore(db, uid: str, raw_email: str = "", email_verified: bool = False) -> bool:
    # 1. Primary lookup: Firestore (default) -> users/{firebase_uid}
    user_ref = db.collection("users").document(uid)
    snap = user_ref.get()
    if snap.exists:
        data = snap.to_dict() or {}
        if _is_record_unlocked(data):
            return True

    # 2. Read-only fallback: match existing paid records by verified email without altering schema.
    normalized_email = _normalize_email(raw_email)
    if normalized_email and email_verified:
        emails_to_check = [normalized_email]
        if raw_email and raw_email != normalized_email:
            emails_to_check.append(raw_email)

        for email_candidate in emails_to_check:
            for doc_snap in _query_users_by_email(db, email_candidate):
                doc_data = doc_snap.to_dict() or {}
                if _is_record_unlocked(doc_data):
                    return True

    return False


def require_paid_user(
    authorization: Optional[str] = Header(default=None),
) -> dict:
    """
    Shared FastAPI dependency that strictly verifies the Firebase ID token
    and confirms the authenticated user has paid access (`is_paid` / `unlocked`)
    in Firestore before allowing access to paid Screenshot Scanner endpoints.
    """
    decoded = _verify_bearer_token(authorization)
    uid = (decoded.get("uid") or "").strip()
    if not uid or not UID_PATTERN.match(uid):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identity in sign-in token.",
        )

    raw_email = (decoded.get("email") or "").strip()
    email_verified = decoded.get("email_verified") is True

    _, db = _init_firebase_admin()
    try:
        is_paid = _is_user_unlocked_in_firestore(
            db=db,
            uid=uid,
            raw_email=raw_email,
            email_verified=email_verified,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Failed to verify paid access for uid=%s: %s", uid, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to verify your Screenshot Scanner access right now. Please try again.",
        )

    if not is_paid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Screenshot Threat Scanner requires a one-time unlock payment for your account.",
        )

    return decoded


def _verify_bearer_token(authorization: Optional[str]) -> dict:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in with Google.",
        )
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

    return decoded


def _verify_optional_bearer_uid(authorization: Optional[str], expected_uid: str) -> dict:
    decoded = _verify_bearer_token(authorization)
    if decoded.get("uid") != expected_uid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authenticated account does not match the requested user.",
        )
    return decoded


def _get_configured_amount_paise() -> int:
    raw = (os.getenv("RAZORPAY_AMOUNT_PAISE") or "").strip()
    if not raw:
        return DEFAULT_PAYMENT_AMOUNT_PAISE
    try:
        amount = int(raw)
        if 100 <= amount <= 10000000:
            return amount
        logger.warning(
            "RAZORPAY_AMOUNT_PAISE=%r out of allowed range [100, 10000000]; using default %d.",
            raw,
            DEFAULT_PAYMENT_AMOUNT_PAISE,
        )
    except ValueError:
        logger.warning(
            "Invalid RAZORPAY_AMOUNT_PAISE=%r; using default %d.",
            raw,
            DEFAULT_PAYMENT_AMOUNT_PAISE,
        )
    return DEFAULT_PAYMENT_AMOUNT_PAISE


def _compute_razorpay_signature(order_id: str, payment_id: str, key_secret: str) -> str:
    payload = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(key_secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


@router.get("/config")
def get_payment_config():
    amount_paise = _get_configured_amount_paise()
    return {
        "amount_paise": amount_paise,
        "amount_inr": amount_paise // 100,
        "currency": "INR",
    }


@router.get("/status", response_model=PaymentStatusResponse)
def get_payment_status(
    authorization: Optional[str] = Header(default=None),
):
    decoded = _verify_bearer_token(authorization)
    uid = (decoded.get("uid") or "").strip()
    if not uid or not UID_PATTERN.match(uid):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identity in sign-in token.",
        )

    raw_email = (decoded.get("email") or "").strip()
    email_verified = decoded.get("email_verified") is True

    _, db = _init_firebase_admin()
    try:
        unlocked = _is_user_unlocked_in_firestore(
            db=db,
            uid=uid,
            raw_email=raw_email,
            email_verified=email_verified,
        )
        return PaymentStatusResponse(is_paid=unlocked, unlocked=unlocked)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Failed to check Firestore payment status for uid=%s: %s", uid, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to verify your Screenshot Scanner access right now. Please try again.",
        )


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

    decoded = _verify_optional_bearer_uid(authorization, uid)

    rzp_client, key_id, _ = _get_razorpay_client()

    amount_paise = _get_configured_amount_paise()
    receipt = f"ps_{uid[:18]}_{int(time.time())}"[:40]
    verified_email = _normalize_email(decoded.get("email"))

    try:
        order = rzp_client.order.create(
            {
                "amount": amount_paise,
                "currency": "INR",
                "receipt": receipt,
                "payment_capture": 1,
                "notes": {
                    "uid": uid,
                    "email": verified_email,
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


def _check_existing_redemption_in_users(db, field_name: str, value: str, current_uid: str) -> None:
    for doc_snap in _query_users_by_field(db, field_name, value):
        owner_id = doc_snap.id
        doc_data = doc_snap.to_dict() or {}
        recorded_uid = str(doc_data.get("uid") or owner_id).strip()
        if owner_id != current_uid or (recorded_uid and recorded_uid != current_uid):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This payment has already been redeemed by another account.",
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

    # 1. Verify authenticated Firebase user BEFORE HMAC comparison or Razorpay API calls.
    decoded = _verify_optional_bearer_uid(authorization, uid)
    normalized_email = _normalize_email(decoded.get("email"))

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

    rzp_client, _, key_secret = _get_razorpay_client()
    if not key_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment gateway secret is not configured on the server.",
        )

    # 2. Constant-time HMAC-SHA256 signature verification
    expected_signature = _compute_razorpay_signature(order_id, payment_id, key_secret)
    if not hmac.compare_digest(expected_signature, signature.lower()):
        logger.warning("Rejected invalid Razorpay signature for uid=%s order=%s", uid, order_id)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment verification failed: invalid signature.",
        )

    # 3. Server-side verification against Razorpay Order & Payment records
    expected_amount_paise = _get_configured_amount_paise()
    try:
        rzp_order = rzp_client.order.fetch(order_id)
        rzp_payment = rzp_client.payment.fetch(payment_id)
    except Exception as exc:
        logger.error("Failed to fetch Razorpay order/payment for uid=%s order=%s: %s", uid, order_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to confirm payment status with Razorpay right now. Please try again.",
        )

    order_notes = rzp_order.get("notes") if isinstance(rzp_order, dict) else {}
    order_notes = order_notes if isinstance(order_notes, dict) else {}
    order_uid = str(order_notes.get("uid") or "").strip()
    if order_uid != uid:
        logger.warning(
            "Rejected mismatched order UID: token_uid=%s order_uid=%s order=%s",
            uid,
            order_uid,
            order_id,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This payment order does not belong to the signed-in account.",
        )

    payment_order_id = str(rzp_payment.get("order_id") or "").strip()
    if payment_order_id and payment_order_id != order_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment ID does not match the specified order.",
        )

    payment_status = str(rzp_payment.get("status") or "").strip().lower()
    if payment_status not in {"captured", "authorized"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment has not been completed or authorized.",
        )

    try:
        payment_amount = int(rzp_payment.get("amount"))
    except (TypeError, ValueError):
        payment_amount = -1
    payment_currency = str(rzp_payment.get("currency") or "").strip().upper()

    if payment_amount != expected_amount_paise or payment_currency != "INR":
        logger.warning(
            "Rejected mismatched payment amount/currency: uid=%s order=%s amount=%s expected=%s currency=%s",
            uid,
            order_id,
            payment_amount,
            expected_amount_paise,
            payment_currency,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment amount or currency does not match the expected unlock fee.",
        )

    # 4. Enforce one-time redemption of payment_id and order_id in Firestore & persist unlock atomically
    _, db = _init_firebase_admin()
    try:
        from firebase_admin import firestore

        _check_existing_redemption_in_users(db, "razorpay_payment_id", payment_id, uid)
        _check_existing_redemption_in_users(db, "payment_id", payment_id, uid)
        _check_existing_redemption_in_users(db, "razorpay_order_id", order_id, uid)
        _check_existing_redemption_in_users(db, "order_id", order_id, uid)

        user_ref = db.collection("users").document(uid)
        redemption_pay_ref = db.collection("payment_redemptions").document(payment_id)
        redemption_ord_ref = db.collection("payment_redemptions").document(order_id)

        transaction = db.transaction()

        @firestore.transactional
        def _redeem_and_unlock(tx):
            pay_snap = redemption_pay_ref.get(transaction=tx)
            if pay_snap.exists:
                existing_uid = str((pay_snap.to_dict() or {}).get("uid") or "").strip()
                if existing_uid and existing_uid != uid:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="This payment has already been redeemed by another account.",
                    )

            ord_snap = redemption_ord_ref.get(transaction=tx)
            if ord_snap.exists:
                existing_uid = str((ord_snap.to_dict() or {}).get("uid") or "").strip()
                if existing_uid and existing_uid != uid:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="This payment order has already been redeemed by another account.",
                    )

            user_snap = user_ref.get(transaction=tx)
            unlock_record = {
                "uid": uid,
                "unlocked": True,
                "is_paid": True,
                "paid_amount_inr": payment_amount // 100,
                "order_id": order_id,
                "payment_id": payment_id,
                "razorpay_order_id": order_id,
                "razorpay_payment_id": payment_id,
                "paid_at": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            }
            if not user_snap.exists:
                unlock_record["createdAt"] = firestore.SERVER_TIMESTAMP
            if normalized_email:
                unlock_record["email"] = normalized_email

            tx.set(user_ref, unlock_record, merge=True)
            tx.set(
                redemption_pay_ref,
                {
                    "uid": uid,
                    "type": "payment",
                    "order_id": order_id,
                    "payment_id": payment_id,
                    "amount_paise": payment_amount,
                    "currency": payment_currency,
                    "redeemed_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )
            tx.set(
                redemption_ord_ref,
                {
                    "uid": uid,
                    "type": "order",
                    "order_id": order_id,
                    "payment_id": payment_id,
                    "amount_paise": payment_amount,
                    "currency": payment_currency,
                    "redeemed_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )

        _redeem_and_unlock(transaction)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Failed to update Firestore paid status for uid=%s: %s", uid, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Payment verified, but we could not update your account status. Please contact support with your payment ID.",
        )

    return VerifyPaymentResponse(
        is_paid=True,
        unlocked=True,
        uid=uid,
        razorpay_order_id=order_id,
        razorpay_payment_id=payment_id,
    )
