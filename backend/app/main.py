from contextlib import asynccontextmanager
import json
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import desc
from sqlalchemy.orm import Session

from .database import Base, SessionLocal, UPLOADS_DIR, engine, ensure_sqlite_columns, get_db
from .models import CitizenFieldReport, KssLineItem, PublicWorksProject
from .schemas import (
    AuditRequest,
    CitizenReportOut,
    KssLineItemOut,
    KssSummaryOut,
    ProjectListResponse,
    ProjectOut,
)
from .services.citizen_verification import (
    backfill_all_project_gps,
    create_citizen_report,
    seed_initial_citizen_reports,
)
from .services.fraud_sanity_engine import run_llm_deep_audit
from .services.geo_classifier import OBLASTS
from .services.kss_auditor import (
    BG_KSS_MARKET_CATALOG,
    benchmark_and_save_kss_rows,
    parse_kss_file_bytes,
    seed_representative_kss_for_projects,
)
from .services.ocds_importer import ingest_cais_eop_ocds_payload
from .services.seed_cases import seed_sample_ocds_cases
from .services.ted_eop_sync import sync_live_bulgarian_tenders


def _serialize_project(p: PublicWorksProject) -> ProjectOut:
    return ProjectOut(
        id=p.id,
        external_id=p.external_id,
        source=p.source,
        eop_url=p.eop_url,
        ted_url=p.ted_url,
        buyer_profile_url=p.buyer_profile_url,
        title_bg=p.title_bg,
        title_en=p.title_en,
        description_bg=p.description_bg,
        description_en=p.description_en,
        governance_level=p.governance_level,
        oblast_code=p.oblast_code,
        oblast_name_bg=p.oblast_name_bg,
        oblast_name_en=p.oblast_name_en,
        municipality=p.municipality,
        latitude=p.latitude,
        longitude=p.longitude,
        buyer_name=p.buyer_name,
        winner_name=p.winner_name,
        winner_city=p.winner_city,
        winner_uic=p.winner_uic,
        cpv_code=p.cpv_code,
        work_category=p.work_category,
        notice_type=p.notice_type,
        procedure_type=p.procedure_type,
        estimated_value_eur=p.estimated_value_eur,
        awarded_value_eur=p.awarded_value_eur,
        effective_value_eur=p.effective_value_eur or 0.0,
        effective_value_bgn=p.effective_value_bgn or 0.0,
        original_currency=p.original_currency or "EUR",
        bids_count=p.bids_count,
        sme_bids_count=p.sme_bids_count,
        publication_date=p.publication_date,
        deadline_date=p.deadline_date,
        modification_reason=p.modification_reason,
        risk_score=p.risk_score or 0,
        risk_level=p.risk_level or "low",
        sanity_verdict=p.sanity_verdict or "reasonable",
        flags=json.loads(p.flags_json or "[]"),
        extracted_metrics=json.loads(p.extracted_metrics_json or "{}"),
        ai_summary_bg=p.ai_summary_bg,
        ai_summary_en=p.ai_summary_en,
        zdoi_questions=json.loads(p.zdoi_questions_json or "[]"),
        ai_provider=p.ai_provider or "heuristic-benchmark",
        kss_source=p.kss_source,
        kss_items_count=p.kss_items_count or 0,
        kss_flagged_items_count=p.kss_flagged_items_count or 0,
        kss_overcharge_eur=p.kss_overcharge_eur or 0.0,
        citizen_reports_count=p.citizen_reports_count or 0,
        citizen_alerts_count=p.citizen_alerts_count or 0,
    )


def _serialize_report(r: CitizenFieldReport) -> CitizenReportOut:
    return CitizenReportOut(
        id=r.id,
        project_id=r.project_id,
        author_name=r.author_name,
        verdict=r.verdict,
        note=r.note,
        photo_url=r.photo_url,
        gps_lat=r.gps_lat,
        gps_lon=r.gps_lon,
        upvotes=r.upvotes or 1,
        created_at=r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "",
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_sqlite_columns()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        count = db.query(PublicWorksProject).count()
        if count == 0:
            seed_sample_ocds_cases(db)
            try:
                await sync_live_bulgarian_tenders(db, limit=45)
            except Exception as exc:
                print(f"[startup] Live TED/CAIS EOP sync skipped or partial: {exc}")
        backfill_all_project_gps(db)
        seed_representative_kss_for_projects(db)
        seed_initial_citizen_reports(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="BG Public Works Watch API",
    description="Monitors Bulgarian national, provincial, and municipal public works procurement, KSS Bills of Quantities, and Citizen Ground-Truth verification.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


@app.get("/api/health")
def health_check(db: Session = Depends(get_db)) -> Dict[str, Any]:
    return {
        "status": "ok",
        "projects_count": db.query(PublicWorksProject).count(),
        "kss_items_count": db.query(KssLineItem).count(),
        "citizen_reports_count": db.query(CitizenFieldReport).count(),
    }


@app.get("/api/overview")
def get_overview(
    governance_level: Optional[str] = None,
    oblast_code: Optional[str] = None,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    q = db.query(PublicWorksProject)
    if governance_level:
        q = q.filter(PublicWorksProject.governance_level == governance_level)
    if oblast_code:
        q = q.filter(PublicWorksProject.oblast_code == oblast_code)

    projects = q.all()
    total_eur = sum(p.effective_value_eur or 0.0 for p in projects)
    total_bgn = sum(p.effective_value_bgn or 0.0 for p in projects)

    flagged = [p for p in projects if (p.risk_score or 0) >= 40]
    flagged_eur = sum(p.effective_value_eur or 0.0 for p in flagged)
    flagged_bgn = sum(p.effective_value_bgn or 0.0 for p in flagged)

    single_bid_awards = [p for p in projects if p.bids_count == 1]
    awarded_with_bids = [p for p in projects if p.bids_count is not None and p.bids_count > 0]

    total_kss_overcharge_eur = sum(p.kss_overcharge_eur or 0.0 for p in projects)
    kss_audited_count = sum(1 for p in projects if (p.kss_items_count or 0) > 0)
    citizen_reports_total = sum(p.citizen_reports_count or 0 for p in projects)
    citizen_alerts_total = sum(p.citizen_alerts_count or 0 for p in projects)

    by_gov: Dict[str, Dict[str, Any]] = {
        lvl: {"level": lvl, "count": 0, "total_eur": 0.0, "flagged_count": 0, "flagged_eur": 0.0, "avg_risk": 0.0}
        for lvl in ("national", "provincial", "municipal")
    }
    by_risk = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    by_cat: Dict[str, Dict[str, Any]] = {}
    flag_counts: Dict[str, Dict[str, Any]] = {}
    authority_risk: Dict[str, Dict[str, Any]] = {}

    for p in projects:
        lvl = p.governance_level if p.governance_level in by_gov else "municipal"
        val = p.effective_value_eur or 0.0
        by_gov[lvl]["count"] += 1
        by_gov[lvl]["total_eur"] += val
        by_gov[lvl]["avg_risk"] += p.risk_score or 0
        if (p.risk_score or 0) >= 40:
            by_gov[lvl]["flagged_count"] += 1
            by_gov[lvl]["flagged_eur"] += val

        rl = p.risk_level if p.risk_level in by_risk else "low"
        by_risk[rl] += 1

        cat = p.work_category or "other_construction"
        if cat not in by_cat:
            by_cat[cat] = {"category": cat, "count": 0, "total_eur": 0.0, "flagged_count": 0}
        by_cat[cat]["count"] += 1
        by_cat[cat]["total_eur"] += val
        if (p.risk_score or 0) >= 40:
            by_cat[cat]["flagged_count"] += 1

        for fl in json.loads(p.flags_json or "[]"):
            code = fl["code"]
            if code not in flag_counts:
                flag_counts[code] = {
                    "code": code,
                    "title_bg": fl["title_bg"].split("(")[0].split(":")[0].strip(),
                    "title_en": fl["title_en"].split("(")[0].split(":")[0].strip(),
                    "severity": fl["severity"],
                    "count": 0,
                    "affected_eur": 0.0,
                }
            flag_counts[code]["count"] += 1
            flag_counts[code]["affected_eur"] += val

        bname = p.buyer_name
        if bname not in authority_risk:
            authority_risk[bname] = {
                "buyer_name": bname,
                "governance_level": p.governance_level,
                "oblast_name_bg": p.oblast_name_bg,
                "oblast_name_en": p.oblast_name_en,
                "count": 0,
                "flagged_count": 0,
                "total_eur": 0.0,
                "max_risk": 0,
            }
        authority_risk[bname]["count"] += 1
        authority_risk[bname]["total_eur"] += val
        authority_risk[bname]["max_risk"] = max(authority_risk[bname]["max_risk"], p.risk_score or 0)
        if (p.risk_score or 0) >= 40:
            authority_risk[bname]["flagged_count"] += 1

    for g in by_gov.values():
        g["total_eur"] = round(g["total_eur"], 2)
        g["flagged_eur"] = round(g["flagged_eur"], 2)
        g["avg_risk"] = round(g["avg_risk"] / g["count"], 1) if g["count"] else 0.0

    top_flags = sorted(flag_counts.values(), key=lambda x: (x["count"], x["affected_eur"]), reverse=True)
    top_authorities = sorted(
        authority_risk.values(),
        key=lambda x: (x["flagged_count"], x["max_risk"], x["total_eur"]),
        reverse=True,
    )[:8]

    return {
        "total_projects": len(projects),
        "total_spend_eur": round(total_eur, 2),
        "total_spend_bgn": round(total_bgn, 2),
        "flagged_projects_count": len(flagged),
        "flagged_spend_eur": round(flagged_eur, 2),
        "flagged_spend_bgn": round(flagged_bgn, 2),
        "single_bidder_rate_pct": round((len(single_bid_awards) / len(awarded_with_bids)) * 100.0, 1) if awarded_with_bids else 0.0,
        "avg_risk_score": round(sum(p.risk_score or 0 for p in projects) / len(projects), 1) if projects else 0.0,
        "total_kss_overcharge_eur": round(total_kss_overcharge_eur, 2),
        "kss_audited_projects_count": kss_audited_count,
        "citizen_reports_total": citizen_reports_total,
        "citizen_alerts_total": citizen_alerts_total,
        "by_governance_level": list(by_gov.values()),
        "by_risk_level": by_risk,
        "by_work_category": sorted(by_cat.values(), key=lambda x: x["total_eur"], reverse=True),
        "top_red_flags": top_flags,
        "top_flagged_authorities": top_authorities,
    }


@app.get("/api/oblasts")
def get_oblasts_summary(
    governance_level: Optional[str] = None,
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    q = db.query(PublicWorksProject)
    if governance_level:
        q = q.filter(PublicWorksProject.governance_level == governance_level)
    projects = q.all()

    stats: Dict[str, Dict[str, Any]] = {}
    for code, names in OBLASTS.items():
        stats[code] = {
            "oblast_code": code,
            "name_bg": names["bg"],
            "name_en": names["en"],
            "projects_count": 0,
            "total_eur": 0.0,
            "total_bgn": 0.0,
            "flagged_count": 0,
            "critical_count": 0,
            "flagged_eur": 0.0,
            "avg_risk_score": 0.0,
            "max_risk_score": 0,
        }

    for p in projects:
        code = p.oblast_code if p.oblast_code in stats else "BG411"
        s = stats[code]
        val_eur = p.effective_value_eur or 0.0
        val_bgn = p.effective_value_bgn or 0.0
        r = p.risk_score or 0
        s["projects_count"] += 1
        s["total_eur"] += val_eur
        s["total_bgn"] += val_bgn
        s["avg_risk_score"] += r
        s["max_risk_score"] = max(s["max_risk_score"], r)
        if r >= 40:
            s["flagged_count"] += 1
            s["flagged_eur"] += val_eur
        if r >= 65:
            s["critical_count"] += 1

    out = []
    for s in stats.values():
        cnt = s["projects_count"]
        s["total_eur"] = round(s["total_eur"], 2)
        s["total_bgn"] = round(s["total_bgn"], 2)
        s["flagged_eur"] = round(s["flagged_eur"], 2)
        s["avg_risk_score"] = round(s["avg_risk_score"] / cnt, 1) if cnt else 0.0
        out.append(s)

    return sorted(out, key=lambda x: (x["flagged_count"], x["total_eur"]), reverse=True)


@app.get("/api/projects", response_model=ProjectListResponse)
def list_projects(
    governance_level: Optional[str] = None,
    oblast_code: Optional[str] = None,
    work_category: Optional[str] = None,
    risk_level: Optional[str] = None,
    sanity_verdict: Optional[str] = None,
    flag_code: Optional[str] = None,
    has_kss: Optional[bool] = None,
    has_citizen_reports: Optional[bool] = None,
    search: Optional[str] = None,
    sort_by: str = Query("risk_desc", pattern="^(risk_desc|value_desc|date_desc|overcharge_desc)$"),
    limit: int = Query(100, ge=1, le=300),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> ProjectListResponse:
    q = db.query(PublicWorksProject)

    if governance_level:
        q = q.filter(PublicWorksProject.governance_level == governance_level)
    if oblast_code:
        q = q.filter(PublicWorksProject.oblast_code == oblast_code)
    if work_category:
        q = q.filter(PublicWorksProject.work_category == work_category)
    if risk_level:
        if risk_level == "flagged":
            q = q.filter(PublicWorksProject.risk_score >= 40)
        else:
            q = q.filter(PublicWorksProject.risk_level == risk_level)
    if sanity_verdict:
        q = q.filter(PublicWorksProject.sanity_verdict == sanity_verdict)
    if flag_code:
        q = q.filter(PublicWorksProject.flags_json.contains(f'"{flag_code}"'))
    if has_kss:
        q = q.filter(PublicWorksProject.kss_items_count > 0)
    if has_citizen_reports:
        q = q.filter(PublicWorksProject.citizen_reports_count > 0)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (PublicWorksProject.title_bg.ilike(term))
            | (PublicWorksProject.buyer_name.ilike(term))
            | (PublicWorksProject.winner_name.ilike(term))
            | (PublicWorksProject.municipality.ilike(term))
            | (PublicWorksProject.description_bg.ilike(term))
        )

    total = q.count()

    if sort_by == "value_desc":
        q = q.order_by(desc(PublicWorksProject.effective_value_eur), desc(PublicWorksProject.risk_score))
    elif sort_by == "date_desc":
        q = q.order_by(desc(PublicWorksProject.publication_date), desc(PublicWorksProject.risk_score))
    elif sort_by == "overcharge_desc":
        q = q.order_by(desc(PublicWorksProject.kss_overcharge_eur), desc(PublicWorksProject.risk_score))
    else:
        q = q.order_by(desc(PublicWorksProject.risk_score), desc(PublicWorksProject.effective_value_eur))

    rows = q.offset(offset).limit(limit).all()
    return ProjectListResponse(total=total, items=[_serialize_project(r) for r in rows])


@app.get("/api/projects/{project_id}", response_model=ProjectOut)
def get_project(project_id: int, db: Session = Depends(get_db)) -> ProjectOut:
    proj = db.query(PublicWorksProject).filter(PublicWorksProject.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    return _serialize_project(proj)


@app.post("/api/projects/{project_id}/audit", response_model=ProjectOut)
async def trigger_ai_audit(
    project_id: int,
    req: AuditRequest,
    db: Session = Depends(get_db),
) -> ProjectOut:
    proj = db.query(PublicWorksProject).filter(PublicWorksProject.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    try:
        await run_llm_deep_audit(proj, api_key=req.api_key, provider=req.provider)
        db.commit()
        db.refresh(proj)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"AI audit failed: {exc}") from exc
    return _serialize_project(proj)


# ==========================================
# Feature 1: KSS (Bill of Quantities) Auditor
# ==========================================

@app.get("/api/kss/catalog")
def get_kss_market_catalog() -> List[Dict[str, Any]]:
    return BG_KSS_MARKET_CATALOG


def _build_kss_summary(db: Session, proj: PublicWorksProject) -> KssSummaryOut:
    items = (
        db.query(KssLineItem)
        .filter(KssLineItem.project_id == proj.id)
        .order_by(KssLineItem.line_no.asc())
        .all()
    )
    tot_kss = round(sum(i.total_price_eur for i in items), 2)
    tot_over = round(sum(i.estimated_overcharge_eur or 0.0 for i in items), 2)
    pct = round((tot_over / tot_kss) * 100.0, 1) if tot_kss > 0 else 0.0
    return KssSummaryOut(
        project_id=proj.id,
        kss_source=proj.kss_source,
        items_count=len(items),
        flagged_items_count=sum(1 for i in items if i.status in ("extreme_overprice", "overpriced")),
        total_kss_eur=tot_kss,
        total_overcharge_eur=tot_over,
        overcharge_pct=pct,
        items=[
            KssLineItemOut(
                id=i.id,
                project_id=i.project_id,
                line_no=i.line_no,
                item_name_bg=i.item_name_bg,
                item_name_en=i.item_name_en,
                unit=i.unit,
                quantity=i.quantity,
                unit_price_eur=i.unit_price_eur,
                total_price_eur=i.total_price_eur,
                matched_catalog_code=i.matched_catalog_code,
                catalog_label_bg=i.catalog_label_bg,
                catalog_label_en=i.catalog_label_en,
                market_min_eur=i.market_min_eur,
                market_max_eur=i.market_max_eur,
                ratio_to_market_max=i.ratio_to_market_max,
                estimated_overcharge_eur=i.estimated_overcharge_eur or 0.0,
                status=i.status,
            )
            for i in items
        ],
    )


@app.get("/api/projects/{project_id}/kss", response_model=KssSummaryOut)
def get_project_kss(project_id: int, db: Session = Depends(get_db)) -> KssSummaryOut:
    proj = db.query(PublicWorksProject).filter(PublicWorksProject.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    return _build_kss_summary(db, proj)


@app.post("/api/projects/{project_id}/kss/upload", response_model=KssSummaryOut)
async def upload_project_kss(
    project_id: int,
    file: UploadFile = File(...),
    currency: Optional[str] = Query(None, description="Override currency: EUR or BGN"),
    db: Session = Depends(get_db),
) -> KssSummaryOut:
    proj = db.query(PublicWorksProject).filter(PublicWorksProject.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    raw_bytes = await file.read()
    try:
        rows, detected_cur = parse_kss_file_bytes(file.filename or "kss.csv", raw_bytes)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse KSS file: {exc}") from exc
    if not rows:
        raise HTTPException(
            status_code=400,
            detail="No valid KSS line items (Name, Unit, Quantity, Unit Price) found in file.",
        )
    benchmark_and_save_kss_rows(
        db,
        proj,
        rows,
        source_label="uploaded_file",
        currency=currency or detected_cur,
    )
    db.refresh(proj)
    return _build_kss_summary(db, proj)


@app.get("/api/kss/template.csv")
def download_kss_csv_template() -> PlainTextResponse:
    sample = (
        "№,Наименование на СМР,Мярка,Количество,Ед. цена (EUR)\n"
        "1,Плътен асфалтобетон за износващ пласт,т,1250,285.00\n"
        "2,Доставка и монтаж на бетонови пътни бордюри 18/35,л.м.,1800,88.00\n"
        "3,Вибропресовани тротоарни плочи,кв.м,2200,74.00\n"
        "4,Доставка и монтаж на паркова пейка с облегалка,бр.,24,1150.00\n"
    )
    return PlainTextResponse(
        content="\ufeff" + sample,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="kss_template_bg.csv"'},
    )


# ==========================================
# Feature 2: Citizen Ground-Truth & Photos
# ==========================================

@app.get("/api/projects/{project_id}/reports", response_model=List[CitizenReportOut])
def list_citizen_reports(project_id: int, db: Session = Depends(get_db)) -> List[CitizenReportOut]:
    rows = (
        db.query(CitizenFieldReport)
        .filter(CitizenFieldReport.project_id == project_id)
        .order_by(CitizenFieldReport.created_at.desc())
        .all()
    )
    return [_serialize_report(r) for r in rows]


@app.post("/api/projects/{project_id}/reports", response_model=CitizenReportOut)
async def submit_citizen_report(
    project_id: int,
    verdict: str = Form(..., pattern="^(unbuilt_phantom|poor_quality|abandoned|verified_ok)$"),
    note: str = Form(..., min_length=5),
    author_name: Optional[str] = Form(None),
    gps_lat: Optional[float] = Form(None),
    gps_lon: Optional[float] = Form(None),
    photo: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
) -> CitizenReportOut:
    proj = db.query(PublicWorksProject).filter(PublicWorksProject.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")

    photo_bytes = None
    photo_name = None
    if photo and photo.filename:
        photo_bytes = await photo.read()
        photo_name = photo.filename

    rep = create_citizen_report(
        db=db,
        project=proj,
        verdict=verdict,
        note=note,
        author_name=author_name,
        gps_lat=gps_lat,
        gps_lon=gps_lon,
        photo_bytes=photo_bytes,
        photo_filename=photo_name,
    )
    return _serialize_report(rep)


@app.post("/api/reports/{report_id}/upvote", response_model=CitizenReportOut)
def upvote_citizen_report(report_id: int, db: Session = Depends(get_db)) -> CitizenReportOut:
    rep = db.query(CitizenFieldReport).filter(CitizenFieldReport.id == report_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="Report not found")
    rep.upvotes = (rep.upvotes or 1) + 1
    db.commit()
    db.refresh(rep)
    return _serialize_report(rep)


# ==========================================
# Sync & OCDS Ingestion
# ==========================================

@app.post("/api/sync/live")
async def trigger_live_sync(
    limit: int = Query(50, ge=10, le=120),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    stats = await sync_live_bulgarian_tenders(db, limit=limit)
    backfill_all_project_gps(db)
    return {"status": "synced", **stats}


@app.post("/api/ingest/ocds")
async def upload_ocds_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    raw = await file.read()
    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid OCDS JSON file: {exc}") from exc
    stats = ingest_cais_eop_ocds_payload(db, payload)
    backfill_all_project_gps(db)
    return {"status": "ingested", "filename": file.filename, **stats}
