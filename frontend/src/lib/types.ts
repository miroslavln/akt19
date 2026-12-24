export type Lang = "bg" | "en";
export type CurrencyMode = "EUR" | "BGN";

export interface RedFlag {
  code: string;
  severity: "critical" | "high" | "medium" | "low";
  points: number;
  title_bg: string;
  title_en: string;
  detail_bg: string;
  detail_en: string;
}

export interface ExtractedMetrics {
  quantity?: number | null;
  unit?: string | null;
  unit_label_bg?: string | null;
  unit_label_en?: string | null;
  unit_cost_eur?: number | null;
  benchmark_min_eur?: number | null;
  benchmark_max_eur?: number | null;
  benchmark_label_bg?: string | null;
  benchmark_label_en?: string | null;
  ratio_to_benchmark_max?: number | null;
  has_quantified_scope: boolean;
  price_to_estimate_pct?: number | null;
}

export interface KssLineItem {
  id: number;
  project_id: number;
  line_no: number;
  item_name_bg: string;
  item_name_en?: string | null;
  unit: string;
  quantity: number;
  unit_price_eur: number;
  total_price_eur: number;
  matched_catalog_code?: string | null;
  catalog_label_bg?: string | null;
  catalog_label_en?: string | null;
  market_min_eur?: number | null;
  market_max_eur?: number | null;
  ratio_to_market_max?: number | null;
  estimated_overcharge_eur: number;
  status: "extreme_overprice" | "overpriced" | "within_market" | "unmatched";
}

export interface KssSummary {
  project_id: number;
  kss_source?: string | null;
  items_count: number;
  flagged_items_count: number;
  total_kss_eur: number;
  total_overcharge_eur: number;
  overcharge_pct: number;
  items: KssLineItem[];
}

export interface CitizenReport {
  id: number;
  project_id: number;
  author_name: string;
  verdict: "unbuilt_phantom" | "poor_quality" | "abandoned" | "verified_ok";
  note: string;
  photo_url?: string | null;
  gps_lat?: number | null;
  gps_lon?: number | null;
  upvotes: number;
  created_at: string;
}

export interface Project {
  id: number;
  external_id: string;
  source: string;
  eop_url?: string | null;
  ted_url?: string | null;
  buyer_profile_url?: string | null;
  title_bg: string;
  title_en?: string | null;
  description_bg?: string | null;
  description_en?: string | null;
  governance_level: "national" | "provincial" | "municipal";
  oblast_code: string;
  oblast_name_bg: string;
  oblast_name_en: string;
  municipality?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  buyer_name: string;
  winner_name?: string | null;
  winner_city?: string | null;
  winner_uic?: string | null;
  cpv_code?: string | null;
  work_category: string;
  notice_type: "tender" | "award" | "modification";
  procedure_type: string;
  estimated_value_eur?: number | null;
  awarded_value_eur?: number | null;
  effective_value_eur: number;
  effective_value_bgn: number;
  original_currency: string;
  bids_count?: number | null;
  sme_bids_count?: number | null;
  publication_date?: string | null;
  deadline_date?: string | null;
  modification_reason?: string | null;
  risk_score: number;
  risk_level: "critical" | "high" | "medium" | "low";
  sanity_verdict: "suspicious_pricing" | "opaque_scope" | "low_competition" | "reasonable";
  flags: RedFlag[];
  extracted_metrics: ExtractedMetrics;
  ai_summary_bg?: string | null;
  ai_summary_en?: string | null;
  zdoi_questions: { bg: string; en: string }[];
  ai_provider: string;
  kss_source?: string | null;
  kss_items_count: number;
  kss_flagged_items_count: number;
  kss_overcharge_eur: number;
  citizen_reports_count: number;
  citizen_alerts_count: number;
}

export interface GovernanceBreakdown {
  level: "national" | "provincial" | "municipal";
  count: number;
  total_eur: number;
  flagged_count: number;
  flagged_eur: number;
  avg_risk: number;
}

export interface OverviewData {
  total_projects: number;
  total_spend_eur: number;
  total_spend_bgn: number;
  flagged_projects_count: number;
  flagged_spend_eur: number;
  flagged_spend_bgn: number;
  single_bidder_rate_pct: number;
  avg_risk_score: number;
  total_kss_overcharge_eur: number;
  kss_audited_projects_count: number;
  citizen_reports_total: number;
  citizen_alerts_total: number;
  by_governance_level: GovernanceBreakdown[];
  by_risk_level: Record<"critical" | "high" | "medium" | "low", number>;
  by_work_category: {
    category: string;
    count: number;
    total_eur: number;
    flagged_count: number;
  }[];
  top_red_flags: {
    code: string;
    title_bg: string;
    title_en: string;
    severity: string;
    count: number;
    affected_eur: number;
  }[];
  top_flagged_authorities: {
    buyer_name: string;
    governance_level: string;
    oblast_name_bg: string;
    oblast_name_en: string;
    count: number;
    flagged_count: number;
    total_eur: number;
    max_risk: number;
  }[];
}

export interface OblastStat {
  oblast_code: string;
  name_bg: string;
  name_en: string;
  projects_count: number;
  total_eur: number;
  total_bgn: number;
  flagged_count: number;
  critical_count: number;
  flagged_eur: number;
  avg_risk_score: number;
  max_risk_score: number;
}
