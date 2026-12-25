import os
from pathlib import Path
from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
UPLOADS_DIR = DATA_DIR / "uploads"
DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(DATA_DIR / 'bg_public_works.db').as_posix()}")

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_sqlite_columns() -> None:
    """Safely add newly introduced columns to existing SQLite tables without losing data."""
    if not DATABASE_URL.startswith("sqlite"):
        return
    new_cols = [
        ("latitude", "FLOAT"),
        ("longitude", "FLOAT"),
        ("kss_source", "VARCHAR(64)"),
        ("kss_items_count", "INTEGER DEFAULT 0"),
        ("kss_flagged_items_count", "INTEGER DEFAULT 0"),
        ("kss_overcharge_eur", "FLOAT DEFAULT 0.0"),
        ("is_consortium", "INTEGER DEFAULT 0"),
        ("consortium_members_json", "TEXT DEFAULT '[]'"),
        ("contractor_meta_json", "TEXT DEFAULT '{}'"),
        ("contract_ref", "VARCHAR(128)"),
    ]
    with engine.begin() as conn:
        rows = conn.execute(text("PRAGMA table_info(public_works_projects)")).fetchall()
        if not rows:
            return
        existing = {r[1] for r in rows}
        for col_name, col_type in new_cols:
            if col_name not in existing:
                conn.execute(text(f"ALTER TABLE public_works_projects ADD COLUMN {col_name} {col_type}"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
