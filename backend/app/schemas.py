from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class RedFlagOut(BaseModel):
    code: str
    severity: str
    points: int
    title_bg: str
    title_en: str
    detail_bg: str
    detail_en: str


class KssLineItemOut(BaseModel):
    id: int
    project_id: int
    line_no: int
    item_name_bg: str
    item_name_en: Optional[str] = None
    unit: str
    quantity: float
    unit_price_eur: float
    total_price_eur: float
    matched_catalog_code: Optional[str] = None
    catalog_label_bg: Optional[str] = None
    catalog_label_en: Optional[str] = None
    market_min_eur: Optional[float] = None
    market_max_eur: Optional[float] = None
    ratio_to_market_max: Optional[float] = None
    estimated_overcharge_eur: float = 0.0
    status: str


class KssSummaryOut(BaseModel):
    project_id: int
    kss_source: Optional[str] = None
    items_count: int
    flagged_items_count: int
    total_kss_eur: float
    total_overcharge_eur: float
    overcharge_pct: float
    items: List[KssLineItemOut]


class CitizenReportOut(BaseModel):
    id: int
    project_id: int
    author_name: str
    verdict: str
    note: str
    photo_url: Optional[str] = None
    gps_lat: Optional[float] = None
    gps_lon: Optional[float] = None
    upvotes: int
    created_at: str


class ProjectOut(BaseModel):
    id: int
    external_id: str
    source: str
    eop_url: Optional[str] = None
    ted_url: Optional[str] = None
    buyer_profile_url: Optional[str] = None
    title_bg: str
    title_en: Optional[str] = None
    description_bg: Optional[str] = None
    description_en: Optional[str] = None
    governance_level: str
    oblast_code: str
    oblast_name_bg: str
    oblast_name_en: str
    municipality: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    buyer_name: str
    winner_name: Optional[str] = None
    winner_city: Optional[str] = None
    winner_uic: Optional[str] = None
    cpv_code: Optional[str] = None
    work_category: str
    notice_type: str
    procedure_type: str
    estimated_value_eur: Optional[float] = None
    awarded_value_eur: Optional[float] = None
    effective_value_eur: float
    effective_value_bgn: float
    original_currency: str
    bids_count: Optional[int] = None
    sme_bids_count: Optional[int] = None
    publication_date: Optional[str] = None
    deadline_date: Optional[str] = None
    modification_reason: Optional[str] = None
    risk_score: int
    risk_level: str
    sanity_verdict: str
    flags: List[RedFlagOut]
    extracted_metrics: Dict[str, Any]
    ai_summary_bg: Optional[str] = None
    ai_summary_en: Optional[str] = None
    zdoi_questions: List[Dict[str, str]] = []
    ai_provider: str
    kss_source: Optional[str] = None
    kss_items_count: int = 0
    kss_flagged_items_count: int = 0
    kss_overcharge_eur: float = 0.0
    citizen_reports_count: int = 0
    citizen_alerts_count: int = 0


class ProjectListResponse(BaseModel):
    total: int
    items: List[ProjectOut]


class AuditRequest(BaseModel):
    api_key: Optional[str] = None
    provider: Optional[str] = None
