"""
Static data build for Akt 19.

Runs the whole pipeline in a fresh, throw-away SQLite database and writes
plain JSON files that the static Next.js site reads in the browser:

    frontend/public/data/index.json            compact rows for every contract (map, KPIs, register)
    frontend/public/data/projects/<id>.json    full detail + КСС line items for one contract
    frontend/public/data/kss-catalog.json      market price catalogue for in-browser КСС audits

Usage:
    python -m backend.build_static                 # last 365 days from TED (production)
    python -m backend.build_static --since-days 90
    python -m backend.build_static --demo          # adds illustrative demo cases (never publish)
    python -m backend.build_static --llm           # Gemini summaries for top flagged (needs GEMINI_API_KEY)

Curated inputs (committed to the repo, all optional):
    content/ocds/*.json                 extra OCDS packages (e.g. below-threshold municipal contracts)
    content/kss/<external_id>.<ext>     real КСС files (.csv / .xlsx / .json / .pdf) for specific contracts
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from .app.database import Base
from .app.main import _build_kss_summary, _serialize_project
from .app.models import PublicWorksProject
from .app.services.forensics import build_forensics_report, run_forensic_enrichment_and_scoring
from .app.services.fraud_sanity_engine import run_llm_deep_audit
from .app.services.geo_classifier import OBLASTS
from .app.services.gps import backfill_all_project_gps
from .app.services.kss_auditor import (
    BG_KSS_MARKET_CATALOG,
    benchmark_and_save_kss_rows,
    parse_kss_file_bytes,
    seed_representative_kss_for_projects,
)
from .app.services.officials import all_officials_catalog, resolve_official
from .app.services.ocds_importer import ingest_cais_eop_ocds_payload
from .app.services.seed_cases import seed_sample_ocds_cases
from .app.services.ted_eop_sync import fetch_ted_window, upsert_ted_notices

ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = ROOT / "content"
DEFAULT_OUT = ROOT / "frontend" / "public" / "data"
BUILD_DB = ROOT / "backend" / "data" / "build.db"


def safe_id(external_id: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", external_id)


ROW_COLUMNS = [
    "external_id",
    "title_bg",
    "governance_level",
    "oblast_code",
    "municipality",
    "latitude",
    "longitude",
    "buyer_name",
    "winner_name",
    "work_category",
    "notice_type",
    "procedure_type",
    "effective_value_eur",
    "bids_count",
    "publication_date",
    "risk_score",
    "sanity_verdict",
    "flags",
    "kss_items_count",
    "kss_flagged_items_count",
    "kss_overcharge_eur",
    "official_id",
]


def short_title(t: str) -> str:
    return t.split("(")[0].split(":")[0].strip()


def _trim(s: str, limit: int = 130) -> str:
    s = " ".join(s.split())
    return s if len(s) <= limit else s[: limit - 1].rstrip() + "…"


class _StrPool:
    """Deduplicates repeated strings into compact integer indices."""

    def __init__(self) -> None:
        self.items: list[str] = []
        self._map: dict[str, int] = {}

    def intern(self, val: str | None) -> int | None:
        if not val:
            return None
        idx = self._map.get(val)
        if idx is None:
            idx = len(self.items)
            self._map[val] = idx
            self.items.append(val)
        return idx


def compact_row(p: PublicWorksProject, pools: dict[str, _StrPool], flag_meta: list, flag_idx: dict[str, int], official_id: str | None) -> list:
    """Compact dictionary-encoded columnar row (keeps index.json well under 1 MB raw)."""
    flags = json.loads(p.flags_json or "[]")
    f_ids = []
    for f in flags:
        key = f"{f['code']}|{f['severity']}"
        fi = flag_idx.get(key)
        if fi is None:
            fi = len(flag_meta)
            flag_idx[key] = fi
            flag_meta.append([f["code"], f["severity"], short_title(f["title_bg"]), short_title(f["title_en"])])
        f_ids.append(fi)
    return [
        p.external_id,
        _trim(p.title_bg, 130),
        pools["gov"].intern(p.governance_level),
        pools["oblast"].intern(p.oblast_code),
        pools["muni"].intern(p.municipality),
        round(p.latitude, 3) if p.latitude is not None else None,
        round(p.longitude, 3) if p.longitude is not None else None,
        pools["buyer"].intern(p.buyer_name),
        pools["winner"].intern(p.winner_name),
        pools["cat"].intern(p.work_category),
        pools["ntype"].intern(p.notice_type),
        pools["proc"].intern(p.procedure_type),
        round(p.effective_value_eur or 0.0),
        p.bids_count,
        p.publication_date,
        p.risk_score or 0,
        pools["verdict"].intern(p.sanity_verdict or "reasonable"),
        f_ids,
        p.kss_items_count or 0,
        p.kss_flagged_items_count or 0,
        round(p.kss_overcharge_eur or 0.0),
        pools["off"].intern(official_id),
    ]


def write_json(path: Path, data, pretty: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        if pretty:
            json.dump(data, fh, ensure_ascii=False, indent=2)
        else:
            json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))


def main() -> int:
    ap = argparse.ArgumentParser(description="Build static JSON data for Akt 19")
    ap.add_argument("--since-days", type=int, default=365, help="TED look-back window in days")
    ap.add_argument("--max-notices", type=int, default=5000)
    ap.add_argument("--no-sync", action="store_true", help="Skip TED download (only curated/demo content)")
    ap.add_argument("--demo", action="store_true", help="Include illustrative demo cases. Never publish these.")
    ap.add_argument("--llm", action="store_true", help="Generate Gemini summaries for top flagged contracts")
    ap.add_argument("--llm-limit", type=int, default=25)
    ap.add_argument("--reuse-chronology", action="store_true", help="Keep existing chronology.json if present")
    ap.add_argument("--reuse-db", action="store_true", help="Re-score and export from existing build.db without re-downloading TED")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()

    # 1. Fresh database (unless --reuse-db)
    BUILD_DB.parent.mkdir(parents=True, exist_ok=True)
    if BUILD_DB.exists() and not args.reuse_db:
        BUILD_DB.unlink()
    engine = create_engine(f"sqlite:///{BUILD_DB.as_posix()}")
    Base.metadata.create_all(bind=engine)
    db = sessionmaker(bind=engine, autoflush=False)()

    # 2. Sources
    since = (datetime.now(timezone.utc) - timedelta(days=args.since_days)).strftime("%Y%m%d")
    fetched = db.query(PublicWorksProject).count() if args.reuse_db else 0
    if not args.no_sync and not args.reuse_db:
        notices = fetch_ted_window(since, max_notices=args.max_notices)
        fetched = len(notices)
        ins, upd = upsert_ted_notices(db, notices)
        print(f"[build] TED: {fetched} notices -> {ins} contracts")

    for f in sorted((CONTENT_DIR / "ocds").glob("*.json")) if (CONTENT_DIR / "ocds").exists() else []:
        stats = ingest_cais_eop_ocds_payload(db, json.loads(f.read_text(encoding="utf-8")))
        print(f"[build] OCDS {f.name}: {stats}")

    if args.demo:
        print("[build] DEMO MODE: adding illustrative cases")
        seed_sample_ocds_cases(db)

    backfill_all_project_gps(db)
    registry = run_forensic_enrichment_and_scoring(db, skip_network=bool(args.no_sync))

    # 3. Curated КСС files
    kss_dir = CONTENT_DIR / "kss"
    if kss_dir.exists():
        by_id = {safe_id(p.external_id): p for p in db.query(PublicWorksProject).all()}
        for f in sorted(kss_dir.iterdir()):
            proj = by_id.get(safe_id(f.stem)) or by_id.get(f.stem)
            if not proj:
                print(f"[build] КСС {f.name}: no matching contract, skipped")
                continue
            rows, cur = parse_kss_file_bytes(f.name, f.read_bytes())
            res = benchmark_and_save_kss_rows(db, proj, rows, source_label="curated_file", currency=cur)
            print(f"[build] КСС {f.name}: {res}")
    if args.demo:
        seed_representative_kss_for_projects(db)

    # 4. Optional LLM summaries
    if args.llm and os.getenv("GEMINI_API_KEY"):
        top = (
            db.query(PublicWorksProject)
            .filter(PublicWorksProject.risk_score >= 65)
            .order_by(PublicWorksProject.risk_score.desc(), PublicWorksProject.effective_value_eur.desc())
            .limit(args.llm_limit)
            .all()
        )
        for p in top:
            try:
                asyncio.run(run_llm_deep_audit(p, provider="gemini"))
                db.commit()
            except Exception as exc:  # keep the build going
                print(f"[build] LLM failed for {p.external_id}: {exc}")

    # 5. Export
    out: Path = args.out
    saved_chronology: bytes | None = None
    if args.reuse_chronology and (out / "chronology.json").exists():
        saved_chronology = (out / "chronology.json").read_bytes()
    if out.exists():
        shutil.rmtree(out)
    (out / "projects").mkdir(parents=True, exist_ok=True)

    projects = db.query(PublicWorksProject).order_by(PublicWorksProject.risk_score.desc()).all()
    pools = {k: _StrPool() for k in ("gov", "oblast", "muni", "buyer", "winner", "cat", "ntype", "proc", "verdict", "off")}
    flag_meta: list = []
    flag_idx: dict[str, int] = {}
    catalog = all_officials_catalog()
    used_officials: dict = {}
    rows = []

    for p in projects:
        off = resolve_official(p.governance_level, p.oblast_code, p.municipality, p.buyer_name, p.publication_date)
        off_id = off["id"] if off else None
        if off_id and off_id in catalog:
            used_officials[off_id] = catalog[off_id]
        rows.append(compact_row(p, pools, flag_meta, flag_idx, off_id))
        proj_dict = json.loads(_serialize_project(p).model_dump_json())
        if off:
            proj_dict["official"] = off
        detail = {
            "project": proj_dict,
            "kss": json.loads(_build_kss_summary(db, p).model_dump_json()) if (p.kss_items_count or 0) > 0 else None,
        }
        write_json(out / "projects" / f"{safe_id(p.external_id)}.json", detail)

    index = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "demo": bool(args.demo),
        "window": {"since": since, "ted_notices": fetched},
        "oblasts": [{"code": c, "bg": n["bg"], "en": n["en"]} for c, n in OBLASTS.items()],
        "flag_meta": flag_meta,
        "pools": {k: v.items for k, v in pools.items()},
        "officials": used_officials,
        "columns": ROW_COLUMNS,
        "rows": rows,
    }
    write_json(out / "index.json", index)
    write_json(out / "kss-catalog.json", BG_KSS_MARKET_CATALOG)
    forensics = build_forensics_report(db, registry=registry)
    write_json(out / "forensics.json", forensics)

    import gzip

    if saved_chronology is not None:
        (out / "chronology.json").write_bytes(saved_chronology)
        print("[build] reused existing chronology.json")
    else:
        from .build_chronology import build_chronology

        asyncio.run(build_chronology(out / "chronology.json"))

    raw = (out / "index.json").read_bytes()
    f_raw = (out / "forensics.json").read_bytes()
    print(
        f"[build] wrote {len(rows)} contracts -> {out} "
        f"(index.json {len(raw) / 1024:,.0f} KB / {len(gzip.compress(raw)) / 1024:,.0f} KB gz, "
        f"forensics.json {len(f_raw) / 1024:,.0f} KB / {len(gzip.compress(f_raw)) / 1024:,.0f} KB gz)"
    )
    db.close()
    engine.dispose()
    return 0


if __name__ == "__main__":
    sys.exit(main())
