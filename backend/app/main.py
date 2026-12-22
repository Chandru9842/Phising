import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database import engine, Base
from app.api.health import router as health_router
from app.api.banks import router as banks_router
from app.api.history import router as history_router
from app.api.urls import router as urls_router
from app.api.sms import router as sms_router
from app.api.screenshot import router as screenshot_router
from app.api.auth import router as auth_router
from app.api.admin_users import router as admin_users_router
from app.api.dossier import router as dossier_router
from app.api.admin_banks import router as admin_banks_router
from app.api.admin_webhooks import router as admin_webhooks_router
from app.api.admin_audit import router as admin_audit_router
from app.api.payments import router as payments_router
from app.core.auth import bootstrap_initial_admin
from app.core.security import validate_production_secret

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("phishshield")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Fail closed in production if SECRET_KEY is missing, short, or blocklisted
    validate_production_secret()

    # Initialize DB tables
    logger.info("Initializing database tables...")
    Base.metadata.create_all(bind=engine)
    try:
        from sqlalchemy import text
        with engine.connect() as conn:
            res = conn.execute(text("PRAGMA table_info(audit_logs)")).fetchall()
            cols = [r[1] for r in res]
            if cols and "prev_hash" not in cols:
                conn.execute(text("ALTER TABLE audit_logs ADD COLUMN prev_hash VARCHAR(64)"))
            if cols and "entry_hash" not in cols:
                conn.execute(text("ALTER TABLE audit_logs ADD COLUMN entry_hash VARCHAR(64)"))

            scan_res = conn.execute(text("PRAGMA table_info(scan_records)")).fetchall()
            scan_cols = [r[1] for r in scan_res]
            if scan_cols and "owner_uid" not in scan_cols:
                conn.execute(text("ALTER TABLE scan_records ADD COLUMN owner_uid VARCHAR(128)"))
            conn.commit()
    except Exception as mig_err:
        logger.warning(f"Database migration check: {mig_err}")

    logger.info("Bootstrapping initial Administrator account if needed...")
    bootstrap_initial_admin()
    logger.info("PhishShield Backend successfully initialized.")
    yield
    logger.info("PhishShield Backend shutting down.")

is_prod = getattr(settings, "ENVIRONMENT", "").lower() == "production"

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Brand-Aware, Explainable Phishing Protection Platform for Indian Banking Customers",
    version="0.1.0",
    docs_url=None if is_prod else "/docs",
    redoc_url=None if is_prod else "/redoc",
    openapi_url=None if is_prod else "/openapi.json",
    lifespan=lifespan
)

# CORS configuration (strip trailing slashes & whitespace, support comma-separated env var)
raw_origins = settings.CORS_ORIGINS
if isinstance(raw_origins, str):
    origins = [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip()]
elif isinstance(raw_origins, list):
    origins = [str(o).strip().rstrip("/") for o in raw_origins if str(o).strip()]
else:
    origins = []

is_wildcard = origins == ["*"]
if not is_wildcard:
    required_origins = [
        "https://phising-two-chi.vercel.app",
        "https://localhost",
        "capacitor://localhost",
        "http://localhost:5173",
    ]
    for req_origin in required_origins:
        if req_origin not in origins:
            origins.append(req_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if is_wildcard else origins,
    allow_credentials=not is_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global Exception Handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Global error on {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"error": "InternalServerError", "message": "An unexpected error occurred. Please try again."}
    )

# Direct root & health endpoints
@app.get("/")
def root():
    return {
        "project": "PhishShield",
        "description": "Phishing Protection for Indian Banking Customers",
        "status": "ok"
    }

# Include routers
app.include_router(health_router, prefix="/api")
app.include_router(health_router, prefix=settings.API_V1_STR)
app.include_router(banks_router, prefix=settings.API_V1_STR)
app.include_router(history_router, prefix=settings.API_V1_STR)
app.include_router(urls_router, prefix=settings.API_V1_STR)
app.include_router(sms_router, prefix=settings.API_V1_STR)
app.include_router(screenshot_router, prefix=settings.API_V1_STR)
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(admin_users_router, prefix=settings.API_V1_STR)
app.include_router(dossier_router, prefix=settings.API_V1_STR)
app.include_router(admin_banks_router, prefix=settings.API_V1_STR)
app.include_router(admin_webhooks_router, prefix=settings.API_V1_STR)
app.include_router(admin_audit_router, prefix=settings.API_V1_STR)
app.include_router(payments_router, prefix="/api")

