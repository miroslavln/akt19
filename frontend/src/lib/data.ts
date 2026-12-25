import {
  ChronologyData,
  DataIndex,
  ForensicsData,
  GovernanceBreakdown,
  KssCatalogEntry,
  OblastStat,
  Official,
  OverviewData,
  ProjectDetail,
  ProjectRow,
  RedFlag,
} from "./types";

/** Set NEXT_PUBLIC_BASE_PATH when hosting under a sub-path (e.g. GitHub Pages "/akt19"). */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
export const DATA_VERSION = "3";
export const dataUrl = (p: string) => `${BASE_PATH}/data/${p}`;

export async function loadIndex(version = DATA_VERSION): Promise<DataIndex> {
  const r = await fetch(`${dataUrl("index.json")}?v=${encodeURIComponent(version)}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`Could not load data/index.json (${r.status})`);
  return hydrateIndex(await r.json());
}

export async function loadChronology(version = DATA_VERSION): Promise<ChronologyData | null> {
  try {
    const r = await fetch(`${dataUrl("chronology.json")}?v=${encodeURIComponent(version)}`, { cache: "no-cache" });
    if (!r.ok) return null;
    return r.json();
  } catch {
    return null;
  }
}

export async function loadForensics(version = DATA_VERSION): Promise<ForensicsData | null> {
  try {
    const r = await fetch(`${dataUrl("forensics.json")}?v=${encodeURIComponent(version)}`, { cache: "no-cache" });
    if (!r.ok) return null;
    return r.json();
  } catch {
    return null;
  }
}

/** Shape of index.json on disk: columnar rows + shared lookups to keep the file small. */
export interface RawIndex {
  generated_at: string;
  demo: boolean;
  window: DataIndex["window"];
  oblasts: DataIndex["oblasts"];
  flag_meta?: [string, RedFlag["severity"], string, string][];
  pools?: Record<string, string[]>;
  officials?: Record<string, Official>;
  columns: string[];
  rows: unknown[][];
}

const safeId = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_");

function riskLevelFromScore(score: number): ProjectRow["risk_level"] {
  if (score >= 65) return "critical";
  if (score >= 40) return "high";
  if (score >= 20) return "medium";
  return "low";
}

export function hydrateIndex(raw: RawIndex): DataIndex {
  const col = Object.fromEntries(raw.columns.map((c, i) => [c, i])) as Record<string, number>;
  const oblastName = Object.fromEntries(raw.oblasts.map((o) => [o.code, o]));
  const pools = raw.pools || {};
  const flagMeta = raw.flag_meta || [];

  const unpool = (poolName: string, val: unknown): string | null => {
    if (val == null) return null;
    if (typeof val === "number") return pools[poolName]?.[val] ?? null;
    return String(val);
  };

  const projects: ProjectRow[] = raw.rows.map((r) => {
    const get = <T,>(k: string) => r[col[k]] as T;
    const titleBg = get<string>("title_bg");
    const code = unpool("oblast", get("oblast_code")) || "BG411";
    const ob = oblastName[code] || { bg: code, en: code };
    const externalId = get<string>("external_id");
    const score = get<number>("risk_score") || 0;

    const rawFlags = (get<number[]>("flags") || []) as number[];
    const flags: RedFlag[] = rawFlags
      .map((fi) => flagMeta[fi])
      .filter(Boolean)
      .map(([c, s, tBg, tEn]) => ({ code: c, severity: s, points: 0, title_bg: tBg, title_en: tEn }));

    const buyer = unpool("buyer", get("buyer_name")) || "";
    const winner = unpool("winner", get("winner_name"));
    const muni = unpool("muni", get("municipality"));
    const officialId = col.official_id != null ? unpool("off", get("official_id")) : null;
    const officialName =
      officialId && raw.officials?.[officialId] ? `${raw.officials[officialId].name_bg} ${raw.officials[officialId].name_en}` : "";

    return {
      external_id: externalId,
      file: safeId(externalId),
      title_bg: titleBg,
      title_en: titleBg,
      governance_level: (unpool("gov", get("governance_level")) || "municipal") as ProjectRow["governance_level"],
      oblast_code: code,
      oblast_name_bg: ob.bg,
      oblast_name_en: ob.en,
      municipality: muni,
      latitude: get("latitude"),
      longitude: get("longitude"),
      buyer_name: buyer,
      winner_name: winner,
      work_category: unpool("cat", get("work_category")) || "other_construction",
      notice_type: unpool("ntype", get("notice_type")) || "award",
      procedure_type: unpool("proc", get("procedure_type")) || "open",
      effective_value_eur: get<number>("effective_value_eur") || 0,
      bids_count: get("bids_count"),
      publication_date: get("publication_date"),
      risk_score: score,
      risk_level: riskLevelFromScore(score),
      sanity_verdict: unpool("verdict", get("sanity_verdict")) || "reasonable",
      flags,
      kss_items_count: get<number>("kss_items_count") || 0,
      kss_flagged_items_count: get<number>("kss_flagged_items_count") || 0,
      kss_overcharge_eur: get<number>("kss_overcharge_eur") || 0,
      official_id: officialId,
      q: [titleBg, buyer, winner, muni, officialName].filter(Boolean).join(" ").toLowerCase(),
    };
  });
  return {
    generated_at: raw.generated_at,
    demo: raw.demo,
    window: raw.window,
    oblasts: raw.oblasts,
    officials: raw.officials || {},
    projects,
  };
}

export async function loadDetail(file: string): Promise<ProjectDetail> {
  const r = await fetch(dataUrl(`projects/${file}.json`));
  if (!r.ok) throw new Error(`Could not load contract ${file} (${r.status})`);
  return r.json();
}

let catalogPromise: Promise<KssCatalogEntry[]> | null = null;
export function loadCatalog(): Promise<KssCatalogEntry[]> {
  if (!catalogPromise) {
    catalogPromise = fetch(dataUrl("kss-catalog.json")).then((r) => {
      if (!r.ok) throw new Error("Could not load КСС catalogue");
      return r.json();
    });
  }
  return catalogPromise;
}

// ───────────────────────── Filtering ─────────────────────────

export interface Filters {
  governanceLevel: string;
  oblast: string | null;
  workCategory: string;
  risk: string;
  flag: string;
  officialId: string | null;
  onlyKss: boolean;
  search: string;
  sortBy: string;
}

export function filterRows(rows: ProjectRow[], f: Filters): ProjectRow[] {
  const term = f.search.trim().toLowerCase();
  const out = rows.filter((p) => {
    if (f.governanceLevel && p.governance_level !== f.governanceLevel) return false;
    if (f.oblast && p.oblast_code !== f.oblast) return false;
    if (f.workCategory && p.work_category !== f.workCategory) return false;
    if (f.risk) {
      if (f.risk === "flagged" ? p.risk_score < 40 : p.risk_level !== f.risk) return false;
    }
    if (f.flag && !p.flags.some((x) => x.code === f.flag)) return false;
    if (f.officialId && p.official_id !== f.officialId) return false;
    if (f.onlyKss && p.kss_items_count <= 0) return false;
    if (term && !p.q.includes(term)) return false;
    return true;
  });
  return sortRows(out, f.sortBy);
}

export function sortRows(rows: ProjectRow[], sortBy: string): ProjectRow[] {
  const s = [...rows];
  const byRisk = (a: ProjectRow, b: ProjectRow) => b.risk_score - a.risk_score || b.effective_value_eur - a.effective_value_eur;
  switch (sortBy) {
    case "value_desc":
      return s.sort((a, b) => b.effective_value_eur - a.effective_value_eur || b.risk_score - a.risk_score);
    case "date_desc":
      return s.sort((a, b) => (b.publication_date || "").localeCompare(a.publication_date || "") || b.risk_score - a.risk_score);
    case "overcharge_desc":
      return s.sort((a, b) => b.kss_overcharge_eur - a.kss_overcharge_eur || byRisk(a, b));
    default:
      return s.sort(byRisk);
  }
}

// ───────────────────────── Aggregation ─────────────────────────

const shortTitle = (t: string) => t.split("(")[0].split(":")[0].trim();

export function computeOverview(rows: ProjectRow[]): OverviewData {
  // Exclude repeated contract-modification notices and obvious >€2B TED data-entry typos from aggregate spend sums
  const spendValue = (p: ProjectRow) =>
    p.notice_type === "modification" || p.effective_value_eur > 2_000_000_000 ? 0 : p.effective_value_eur;

  const total = rows.reduce((a, p) => a + spendValue(p), 0);
  const flagged = rows.filter((p) => p.risk_score >= 40);
  const withBids = rows.filter((p) => p.bids_count != null && p.bids_count > 0);
  const single = rows.filter((p) => p.bids_count === 1);

  const tiers: Record<string, GovernanceBreakdown> = {};
  for (const lvl of ["national", "provincial", "municipal"] as const) {
    tiers[lvl] = { level: lvl, count: 0, total_eur: 0, flagged_count: 0, flagged_eur: 0, avg_risk: 0 };
  }
  const byRisk = { critical: 0, high: 0, medium: 0, low: 0 };
  const flagMap = new Map<string, OverviewData["top_red_flags"][number]>();
  const authMap = new Map<string, OverviewData["top_flagged_authorities"][number]>();

  for (const p of rows) {
    const val = spendValue(p);
    const g = tiers[p.governance_level] || tiers.municipal;
    g.count++;
    g.total_eur += val;
    g.avg_risk += p.risk_score;
    if (p.risk_score >= 40) {
      g.flagged_count++;
      g.flagged_eur += val;
    }
    byRisk[(p.risk_level in byRisk ? p.risk_level : "low") as keyof typeof byRisk]++;

    for (const f of p.flags) {
      const e =
        flagMap.get(f.code) ||
        { code: f.code, title_bg: shortTitle(f.title_bg), title_en: shortTitle(f.title_en), severity: f.severity, count: 0, affected_eur: 0 };
      e.count++;
      e.affected_eur += val;
      flagMap.set(f.code, e);
    }

    const a =
      authMap.get(p.buyer_name) ||
      {
        buyer_name: p.buyer_name,
        governance_level: p.governance_level,
        oblast_name_bg: p.oblast_name_bg,
        oblast_name_en: p.oblast_name_en,
        count: 0,
        flagged_count: 0,
        total_eur: 0,
        max_risk: 0,
      };
    a.count++;
    a.total_eur += val;
    a.max_risk = Math.max(a.max_risk, p.risk_score);
    if (p.risk_score >= 40) a.flagged_count++;
    authMap.set(p.buyer_name, a);
  }

  for (const g of Object.values(tiers)) g.avg_risk = g.count ? Math.round((g.avg_risk / g.count) * 10) / 10 : 0;

  return {
    total_projects: rows.length,
    total_spend_eur: total,
    flagged_projects_count: flagged.length,
    flagged_spend_eur: flagged.reduce((a, p) => a + spendValue(p), 0),
    single_bidder_rate_pct: withBids.length ? Math.round((single.length / withBids.length) * 1000) / 10 : 0,
    avg_risk_score: rows.length ? Math.round((rows.reduce((a, p) => a + p.risk_score, 0) / rows.length) * 10) / 10 : 0,
    total_kss_overcharge_eur: rows.reduce((a, p) => a + p.kss_overcharge_eur, 0),
    kss_audited_projects_count: rows.filter((p) => p.kss_items_count > 0).length,
    by_governance_level: Object.values(tiers),
    by_risk_level: byRisk,
    top_red_flags: [...flagMap.values()].sort((a, b) => b.count - a.count || b.affected_eur - a.affected_eur),
    top_flagged_authorities: [...authMap.values()]
      .sort((a, b) => b.flagged_count - a.flagged_count || b.max_risk - a.max_risk || b.total_eur - a.total_eur)
      .slice(0, 8),
  };
}

export function computeOblastStats(rows: ProjectRow[], oblasts: DataIndex["oblasts"]): OblastStat[] {
  const stats = new Map<string, OblastStat>();
  for (const o of oblasts) {
    stats.set(o.code, {
      oblast_code: o.code,
      name_bg: o.bg,
      name_en: o.en,
      projects_count: 0,
      total_eur: 0,
      flagged_count: 0,
      critical_count: 0,
      flagged_eur: 0,
      avg_risk_score: 0,
      max_risk_score: 0,
    });
  }
  for (const p of rows) {
    const s = stats.get(p.oblast_code) || stats.get("BG411");
    if (!s) continue;
    const val = p.notice_type === "modification" || p.effective_value_eur > 2_000_000_000 ? 0 : p.effective_value_eur;
    s.projects_count++;
    s.total_eur += val;
    s.avg_risk_score += p.risk_score;
    s.max_risk_score = Math.max(s.max_risk_score, p.risk_score);
    if (p.risk_score >= 40) {
      s.flagged_count++;
      s.flagged_eur += val;
    }
    if (p.risk_score >= 65) s.critical_count++;
  }
  for (const s of stats.values()) {
    s.avg_risk_score = s.projects_count ? Math.round((s.avg_risk_score / s.projects_count) * 10) / 10 : 0;
  }
  return [...stats.values()];
}
