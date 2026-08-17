import os
import time
import logging
from datetime import datetime

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine, text, Column, Integer, DateTime
from sqlalchemy.orm import DeclarativeBase, Session
from sqlalchemy.exc import OperationalError

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
POSTGRES_USER = os.environ["POSTGRES_USER"]
POSTGRES_PASSWORD = os.environ["POSTGRES_PASSWORD"]
POSTGRES_HOST = os.environ.get("POSTGRES_HOST", "db")
POSTGRES_PORT = os.environ.get("POSTGRES_PORT", "5432")
POSTGRES_DB = os.environ["POSTGRES_DB"]

DATABASE_URL = (
    f"postgresql://{POSTGRES_USER}:{POSTGRES_PASSWORD}"
    f"@{POSTGRES_HOST}:{POSTGRES_PORT}/{POSTGRES_DB}"
)

# CORS: allow the browser (served from the frontend container) to reach the backend.
# FRONTEND_ORIGIN should be the browser-facing URL of the frontend,
# e.g. http://<server-ip>:3000  — NOT the API URL.
# Falls back to wildcard for local dev if not set.
FRONTEND_ORIGIN = os.environ.get("FRONTEND_ORIGIN", "")
ALLOWED_ORIGINS = [FRONTEND_ORIGIN] if FRONTEND_ORIGIN else ["*"]

# ---------------------------------------------------------------------------
# SQLAlchemy ORM
# ---------------------------------------------------------------------------
class Base(DeclarativeBase):
    pass


class Visit(Base):
    __tablename__ = "visits"

    id = Column(Integer, primary_key=True, autoincrement=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


# ---------------------------------------------------------------------------
# DB engine — created once at module level, used across requests
# ---------------------------------------------------------------------------
engine: "create_engine" = None  # type: ignore[assignment]


def _connect_with_retry(url: str, retries: int = 10, delay: float = 3.0):
    """Attempt to connect to Postgres up to `retries` times before raising."""
    for attempt in range(1, retries + 1):
        try:
            eng = create_engine(url, pool_pre_ping=True)
            # Test the connection immediately
            with eng.connect() as conn:
                conn.execute(text("SELECT 1"))
            log.info("Database connection established on attempt %d", attempt)
            return eng
        except OperationalError as exc:
            log.warning(
                "DB not ready (attempt %d/%d): %s", attempt, retries, exc
            )
            if attempt == retries:
                raise
            time.sleep(delay)


# ---------------------------------------------------------------------------
# FastAPI application
# ---------------------------------------------------------------------------
app = FastAPI(title="Server Health Check", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event():
    global engine
    log.info("Connecting to database …")
    engine = _connect_with_retry(DATABASE_URL)

    # Create tables if they don't exist
    Base.metadata.create_all(engine)
    log.info("Database tables verified / created.")


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/health")
def health():
    """Simple liveness probe — no DB required."""
    return {"status": "ok", "service": "backend"}


@app.get("/health/db")
def health_db():
    """Readiness probe — exercises the DB connection."""
    try:
        with engine.connect() as conn:
            result = conn.execute(text("SELECT NOW()"))
            db_time = result.scalar()
        return {"status": "ok", "db_time": str(db_time)}
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail={"status": "error", "message": str(exc)},
        )


@app.post("/visits", status_code=201)
def create_visit():
    """Insert a visit row and return the new total count."""
    with Session(engine) as session:
        visit = Visit(created_at=datetime.utcnow())
        session.add(visit)
        session.commit()
        total = session.query(Visit).count()
    return {"total_visits": total}


@app.get("/visits")
def get_visits():
    """Return total visit count and the last 5 timestamps."""
    with Session(engine) as session:
        total = session.query(Visit).count()
        recent = (
            session.query(Visit)
            .order_by(Visit.created_at.desc())
            .limit(5)
            .all()
        )
    return {
        "total_visits": total,
        "recent_visits": [v.created_at.isoformat() + "Z" for v in recent],
    }
