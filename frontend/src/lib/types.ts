export type Lang = "bg" | "en";

export interface RedFlag {
  code: string;
  severity: "critical" | "high" | "medium" | "low";
  points: number;
  title_bg: string;
  title_en: string;
  detail_bg?: string;
  detail_en?: string;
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
  kss_source?: string | null;
  items_count: number;
  flagged_items_count: number;
  total_kss_eur: number;
  total_overcharge_eur: number;
  overcharge_pct: number;
  items: KssLineItem[];
}

export interface KssCatalogEntry {
  code: string;
  keywords: string[];
  units: string[];
  min_eur: number;
  max_eur: number;
  label_bg: string;
  label_en: string;
}

export interface Official {
  id: string;
  name_bg: string;
  name_en: string;
  role: "pm" | "mayor";
  party_bg: string;
  party_en: string;
  city_bg: string;
  city_en: string;
  start: string;
  end: string | null;
}

/** Compact per-contract row shipped in index.json (map, KPIs, register). */
export interface ProjectRow {
  external_id: string;
  file: string;
  title_bg: string;
  title_en?: string | null;
  governance_level: "national" | "provincial" | "municipal";
  oblast_code: string;
  oblast_name_bg: string;
  oblast_name_en: string;
  municipality?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  buyer_name: string;
  winner_name?: string | null;
  work_category: string;
  notice_type: string;
  procedure_type: string;
  effective_value_eur: number;
  estimated_value_eur?: number | null;
  bids_count?: number | null;
  publication_date?: string | null;
  risk_score: number;
  risk_level: "critical" | "high" | "medium" | "low";
  sanity_verdict: string;
  flags: RedFlag[];
  kss_items_count: number;
  kss_flagged_items_count: number;
  kss_overcharge_eur: number;
  official_id?: string | null;
  q: string;
}

export interface ConsortiumMember {
  name: string;
  uic?: string | null;
  is_dzzd?: boolean;
  size?: string | null;
  founded_year?: number | null;
  founded_date?: string | null;
  capital_eur?: number | null;
  legal_form?: string | null;
  seat_city?: string | null;
  vat_valid?: boolean | null;
  owners?: string[];
  managers?: string[];
}

export interface ContractorMeta {
  uic?: string | null;
  source?: string;
  name?: string | null;
  legal_form?: string | null;
  founded_date?: string | null;
  founded_year?: number | null;
  capital_eur?: number | null;
  seat_city?: string | null;
  nace_bg?: string | null;
  managers?: string[];
  owners?: string[];
  latest_fin_report_year?: number | null;
  vat_valid?: boolean | null;
}

/** Full contract detail shipped in projects/<file>.json. */
export interface Project {
  external_id: string;
  eop_url?: string | null;
  ted_url?: string | null;
  title_bg: string;
  title_en?: string | null;
  description_bg?: string | null;
  governance_level: string;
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
  is_consortium?: boolean;
  consortium_members?: ConsortiumMember[];
  contractor_meta?: ContractorMeta;
  contract_ref?: string | null;
  cpv_code?: string | null;
  work_category: string;
  notice_type: string;
  procedure_type: string;
  estimated_value_eur?: number | null;
  awarded_value_eur?: number | null;
  effective_value_eur: number;
  bids_count?: number | null;
  publication_date?: string | null;
  deadline_date?: string | null;
  risk_score: number;
  risk_level: string;
  sanity_verdict: string;
  flags: RedFlag[];
  extracted_metrics: ExtractedMetrics;
  ai_summary_bg?: string | null;
  ai_summary_en?: string | null;
  zdoi_questions: { bg: string; en: string }[];
  ai_provider: string;
  kss_items_count: number;
  kss_overcharge_eur: number;
  official?: Official | null;
}

export interface ProjectDetail {
  project: Project;
  kss: KssSummary | null;
}

export interface ChronologyYearBucket {
  year: number;
  low: number;
  medium: number;
  high: number;
  critical: number;
  spend_low: number;
  spend_medium: number;
  spend_high: number;
  spend_critical: number;
}

export interface ChronologyScope {
  label_bg: string;
  label_en: string;
  role: "pm" | "mayor";
  total: number;
  tenures: Official[];
  years: ChronologyYearBucket[];
}

export interface ChronologyData {
  generated_at: string;
  years: number[];
  start_date: string;
  end_date: string;
  total_notices: number;
  scopes: Record<string, ChronologyScope>;
}

export interface ForensicSampleContract {
  external_id: string;
  file: string;
  title_bg: string;
  buyer_name?: string;
  value_eur: number;
  risk_score?: number;
  bids_count?: number | null;
  via_dzzd?: boolean;
  publication_date?: string | null;
  contract_ref?: string | null;
}

export interface CapturedAuthorityLead {
  buyer_name: string;
  governance_level: string;
  oblast_code: string;
  oblast_bg: string;
  oblast_en: string;
  dominant_contractor: string;
  dominant_uic?: string | null;
  contractor_awards: number;
  total_authority_awards: number;
  via_consortium_count: number;
  single_bid_awards: number;
  contractor_eur: number;
  authority_total_eur: number;
  share_pct: number;
  official_bg?: string | null;
  official_en?: string | null;
  official_role?: "pm" | "mayor" | null;
  sample_contracts: ForensicSampleContract[];
}

export interface UnmaskedCorporateGroup {
  uic?: string | null;
  name: string;
  legal_form?: string | null;
  seat_city?: string | null;
  founded_year?: number | null;
  capital_eur?: number | null;
  company_size?: string | null;
  vat_valid?: boolean | null;
  owners: string[];
  managers: string[];
  total_awards: number;
  direct_awards: number;
  consortium_awards: number;
  total_eur: number;
  direct_eur: number;
  consortium_eur: number;
  single_bid_rate_pct: number;
  consortium_aliases: string[];
  co_partners: { name: string; uic?: string | null; joint_awards: number; joint_eur: number }[];
  top_buyers: { buyer_name: string; awards: number; eur: number }[];
  top_contracts: ForensicSampleContract[];
}

export interface CeilingSniperLead {
  external_id: string;
  file: string;
  title_bg: string;
  buyer_name: string;
  oblast_bg: string;
  oblast_en: string;
  winner_name?: string | null;
  winner_uic?: string | null;
  estimated_eur: number;
  awarded_eur: number;
  gap_eur: number;
  match_pct: number;
  risk_score: number;
  publication_date?: string | null;
}

export interface EngineeringLoopholeLead {
  external_id: string;
  file: string;
  title_bg: string;
  buyer_name: string;
  oblast_bg: string;
  oblast_en: string;
  winner_name?: string | null;
  winner_uic?: string | null;
  value_eur: number;
  match_pct?: number | null;
  bids_count?: number | null;
  has_author_supervision: boolean;
  risk_score: number;
  publication_date?: string | null;
}

export interface CapacityAnomalyLead {
  external_id: string;
  file: string;
  title_bg: string;
  buyer_name: string;
  winner_name?: string | null;
  winner_uic?: string | null;
  value_eur: number;
  founded_year?: number | null;
  capital_eur?: number | null;
  company_size?: string | null;
  vat_valid?: boolean | null;
  detail_bg: string;
  detail_en: string;
  risk_score: number;
  publication_date?: string | null;
}

export interface DirectAwardLead {
  external_id: string;
  file: string;
  title_bg: string;
  buyer_name: string;
  oblast_bg: string;
  oblast_en: string;
  winner_name?: string | null;
  winner_uic?: string | null;
  value_eur: number;
  risk_score: number;
  publication_date?: string | null;
}

export interface AnnexClusterLead {
  buyer_name: string;
  winner_name: string;
  annex_count: number;
  max_contract_eur: number;
  reasons: string[];
  sample_contracts: ForensicSampleContract[];
}

export interface ForensicsData {
  generated_at: string;
  summary: {
    captured_authorities_count: number;
    captured_eur: number;
    consortium_awards_count: number;
    consortium_eur: number;
    unmasked_firms_count: number;
    registry_enriched_firms_count: number;
    ceiling_snipers_count: number;
    ceiling_snipers_eur: number;
    engineering_loophole_count: number;
    engineering_loophole_eur: number;
    engineering_single_bid_pct: number;
    engineering_avg_ceiling_pct?: number | null;
    capacity_anomalies_count: number;
    direct_awards_count: number;
    direct_awards_eur: number;
  };
  captured_authorities: CapturedAuthorityLead[];
  unmasked_groups: UnmaskedCorporateGroup[];
  ceiling_snipers: CeilingSniperLead[];
  engineering_loophole: EngineeringLoopholeLead[];
  capacity_anomalies: CapacityAnomalyLead[];
  direct_awards: DirectAwardLead[];
  annex_clusters: AnnexClusterLead[];
  price_distribution?: {
    bins: string[];
    single: number[];
    multi: number[];
    single_n: number;
    multi_n: number;
    single_near_ceiling_pct: number;
    multi_near_ceiling_pct: number;
    single_avg_discount_pct: number;
    multi_avg_discount_pct: number;
    excluded_exact_100: number;
  };
  /** [buyer, level, awards, total_eur, top_share_pct, top_firm, top_firm_awards, single_bid_awards] */
  authority_scatter?: [string, string, number, number, number, string, number, number][];
}

export interface DataIndex {
  generated_at: string;
  demo: boolean;
  window: { since: string; ted_notices: number };
  oblasts: { code: string; bg: string; en: string }[];
  officials: Record<string, Official>;
  projects: ProjectRow[];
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
  flagged_projects_count: number;
  flagged_spend_eur: number;
  single_bidder_rate_pct: number;
  avg_risk_score: number;
  total_kss_overcharge_eur: number;
  kss_audited_projects_count: number;
  by_governance_level: GovernanceBreakdown[];
  by_risk_level: Record<"critical" | "high" | "medium" | "low", number>;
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
  flagged_count: number;
  critical_count: number;
  flagged_eur: number;
  avg_risk_score: number;
  max_risk_score: number;
}
