from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from .database import Base


class PublicWorksProject(Base):
    __tablename__ = "public_works_projects"

    id = Column(Integer, primary_key=True, index=True)
    external_id = Column(String(128), unique=True, index=True, nullable=False)
    source = Column(String(64), default="CAIS_EOP_TED", index=True)

    # Links to official dossiers
    eop_url = Column(String(512), nullable=True)
    ted_url = Column(String(512), nullable=True)
    buyer_profile_url = Column(String(512), nullable=True)

    # Core text
    title_bg = Column(Text, nullable=False)
    title_en = Column(Text, nullable=True)
    description_bg = Column(Text, nullable=True)
    description_en = Column(Text, nullable=True)

    # Governance & Geography + Exact GPS Coordinates
    governance_level = Column(String(32), index=True, nullable=False)
    oblast_code = Column(String(16), index=True, nullable=False)
    oblast_name_bg = Column(String(128), nullable=False)
    oblast_name_en = Column(String(128), nullable=False)
    municipality = Column(String(128), index=True, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)

    # Parties
    buyer_name = Column(String(256), index=True, nullable=False)
    winner_name = Column(String(256), index=True, nullable=True)
    winner_city = Column(String(128), nullable=True)
    winner_uic = Column(String(64), nullable=True)

    # Classification & Procedure
    cpv_code = Column(String(32), index=True, nullable=True)
    work_category = Column(String(64), index=True, nullable=False)
    notice_type = Column(String(32), index=True, default="award")
    procedure_type = Column(String(64), default="open")

    # Financials (Normalized to EUR and BGN; fixed peg 1 EUR = 1.95583 BGN)
    estimated_value_eur = Column(Float, nullable=True)
    awarded_value_eur = Column(Float, nullable=True)
    effective_value_eur = Column(Float, index=True, default=0.0)
    effective_value_bgn = Column(Float, default=0.0)
    original_currency = Column(String(16), default="EUR")

    # Competition & Dates
    bids_count = Column(Integer, nullable=True)
    sme_bids_count = Column(Integer, nullable=True)
    publication_date = Column(String(32), index=True, nullable=True)
    deadline_date = Column(String(32), nullable=True)
    modification_reason = Column(Text, nullable=True)

    # Fraud & Sanity Assessment
    risk_score = Column(Integer, index=True, default=0)
    risk_level = Column(String(32), index=True, default="low")
    sanity_verdict = Column(String(64), default="reasonable")
    flags_json = Column(Text, default="[]")
    extracted_metrics_json = Column(Text, default="{}")
    ai_summary_bg = Column(Text, nullable=True)
    ai_summary_en = Column(Text, nullable=True)
    zdoi_questions_json = Column(Text, default="[]")
    ai_provider = Column(String(64), default="heuristic-benchmark")

    # KSS (Bill of Quantities) Line-Item Rollup
    kss_source = Column(String(64), nullable=True)
    kss_items_count = Column(Integer, default=0)
    kss_flagged_items_count = Column(Integer, default=0)
    kss_overcharge_eur = Column(Float, default=0.0)

    # Citizen Ground-Truth Verification Rollup
    citizen_reports_count = Column(Integer, default=0)
    citizen_alerts_count = Column(Integer, default=0)

    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class KssLineItem(Base):
    """Individual line item in a Bulgarian Bill of Quantities (КСС - Количествено-стойностна сметка)."""

    __tablename__ = "kss_line_items"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("public_works_projects.id"), index=True, nullable=False)
    line_no = Column(Integer, default=1)
    item_name_bg = Column(Text, nullable=False)
    item_name_en = Column(Text, nullable=True)
    unit = Column(String(32), nullable=False)
    quantity = Column(Float, nullable=False)
    unit_price_eur = Column(Float, nullable=False)
    total_price_eur = Column(Float, nullable=False)

    matched_catalog_code = Column(String(64), nullable=True)
    catalog_label_bg = Column(String(256), nullable=True)
    catalog_label_en = Column(String(256), nullable=True)
    market_min_eur = Column(Float, nullable=True)
    market_max_eur = Column(Float, nullable=True)
    ratio_to_market_max = Column(Float, nullable=True)
    estimated_overcharge_eur = Column(Float, default=0.0)
    status = Column(String(32), default="unmatched")  # extreme_overprice | overpriced | within_market | unmatched


class CitizenFieldReport(Base):
    """Ground-truth citizen verification report with optional on-site photo and GPS pin."""

    __tablename__ = "citizen_field_reports"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("public_works_projects.id"), index=True, nullable=False)
    author_name = Column(String(128), default="Граждански наблюдател")
    verdict = Column(String(32), index=True, nullable=False)  # unbuilt_phantom | poor_quality | abandoned | verified_ok
    note = Column(Text, nullable=False)
    photo_url = Column(String(512), nullable=True)
    gps_lat = Column(Float, nullable=True)
    gps_lon = Column(Float, nullable=True)
    upvotes = Column(Integer, default=1)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
