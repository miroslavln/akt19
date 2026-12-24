"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import BulgariaOblastMap from "@/components/BulgariaOblastMap";
import ProjectAuditDrawer from "@/components/ProjectAuditDrawer";
import SyncUploadModal from "@/components/SyncUploadModal";
import { ScoreBar, SectionHead, Segmented } from "@/components/ui";
import {
  formatMoney,
  getCategoryLabel,
  getGovernanceLabel,
  LABELS,
  moneyParts,
} from "@/lib/i18n";
import { C, riskTextColor, RISK_SCALE, severityColor } from "@/lib/palette";
import { CurrencyMode, Lang, OblastStat, OverviewData, Project } from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

type DrawerTab = "overview" | "kss" | "ground_truth";

function shortFlag(title: string) {
  return title.split("(")[0].split(":")[0].trim();
}

export default function DashboardPage() {
  const [lang, setLang] = useState<Lang>("bg");
  const [currency, setCurrency] = useState<CurrencyMode>("EUR");

  const [governanceLevel, setGovernanceLevel] = useState<string>("");
  const [selectedOblast, setSelectedOblast] = useState<string | null>(null);
  const [workCategory, setWorkCategory] = useState("");
  const [riskFilter, setRiskFilter] = useState("");
  const [flagFilter, setFlagFilter] = useState("");
  const [onlyKss, setOnlyKss] = useState(false);
  const [onlyCitizen, setOnlyCitizen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("risk_desc");

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [oblasts, setOblasts] = useState<OblastStat[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [totalProjects, setTotalProjects] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");
  const [syncOpen, setSyncOpen] = useState(false);

  const t = LABELS[lang];

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ov = new URLSearchParams();
      if (governanceLevel) ov.set("governance_level", governanceLevel);
      if (selectedOblast) ov.set("oblast_code", selectedOblast);

      const ob = new URLSearchParams();
      if (governanceLevel) ob.set("governance_level", governanceLevel);

      const pr = new URLSearchParams();
      if (governanceLevel) pr.set("governance_level", governanceLevel);
      if (selectedOblast) pr.set("oblast_code", selectedOblast);
      if (workCategory) pr.set("work_category", workCategory);
      if (riskFilter) pr.set("risk_level", riskFilter);
      if (flagFilter) pr.set("flag_code", flagFilter);
      if (onlyKss) pr.set("has_kss", "true");
      if (onlyCitizen) pr.set("has_citizen_reports", "true");
      if (searchQuery.trim()) pr.set("search", searchQuery.trim());
      pr.set("sort_by", sortBy);
      pr.set("limit", "100");

      const [a, b, c] = await Promise.all([
        fetch(`${API_BASE}/api/overview?${ov}`),
        fetch(`${API_BASE}/api/oblasts?${ob}`),
        fetch(`${API_BASE}/api/projects?${pr}`),
      ]);
      if (!a.ok || !b.ok || !c.ok) throw new Error(`API unreachable at ${API_BASE}`);
      const [aj, bj, cj] = await Promise.all([a.json(), b.json(), c.json()]);
      setOverview(aj);
      setOblasts(bj);
      setProjects(cj.items || []);
      setTotalProjects(cj.total || 0);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [governanceLevel, selectedOblast, workCategory, riskFilter, flagFilter, onlyKss, onlyCitizen, searchQuery, sortBy]);

  useEffect(() => {
    const id = setTimeout(loadData, 150);
    return () => clearTimeout(id);
  }, [loadData]);

  function handleProjectUpdated(updated: Project) {
    setActiveProject(updated);
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    loadData();
  }

  function openProject(p: Project, tab: DrawerTab = "overview") {
    setDrawerTab(tab);
    setActiveProject(p);
  }

  const anyFilter =
    !!selectedOblast || !!governanceLevel || !!workCategory || !!riskFilter || !!flagFilter || onlyKss || onlyCitizen || !!searchQuery;

  function resetFilters() {
    setSelectedOblast(null);
    setGovernanceLevel("");
    setWorkCategory("");
    setRiskFilter("");
    setFlagFilter("");
    setOnlyKss(false);
    setOnlyCitizen(false);
    setSearchQuery("");
  }

  const flaggedShare =
    overview && overview.total_spend_eur > 0 ? Math.round((overview.flagged_spend_eur / overview.total_spend_eur) * 100) : 0;
  const headlineSpend = moneyParts(overview?.total_spend_eur, currency, lang);
  const selectedOblastName = selectedOblast
    ? oblasts.find((o) => o.oblast_code === selectedOblast)?.[lang === "bg" ? "name_bg" : "name_en"]
    : null;

  const asOf = useMemo(() => {
    const latest = projects.reduce<string>((acc, p) => (p.publication_date && p.publication_date > acc ? p.publication_date : acc), "");
    if (!latest) return "";
    const [y, mo, d] = latest.split("-").map(Number);
    const months = lang === "bg"
      ? ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"]
      : ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return lang === "bg" ? `${d} ${months[mo - 1]} ${y} г.` : `${d} ${months[mo - 1]} ${y}`;
  }, [projects, lang]);

  const maxTierTotal = useMemo(
    () => Math.max(1, ...(overview?.by_governance_level || []).map((g) => g.total_eur)),
    [overview]
  );
  const topFlags = (overview?.top_red_flags || []).slice(0, 7);
  const maxFlagCount = Math.max(1, ...topFlags.map((f) => f.count));

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* ─────────────── Masthead ─────────────── */}
      <header className="sticky top-0 z-30 bg-paper/92 backdrop-blur border-b border-rule">
        <div className="mx-auto max-w-[1440px] px-6 lg:px-10 h-14 flex items-center justify-between gap-6">
          <div className="flex items-baseline gap-4 min-w-0">
            <span className="text-[18px] font-semibold tracking-[-0.02em] whitespace-nowrap">
              {t.appTitle}
              <span className="text-accent">.</span>
            </span>
            <span className="hidden md:inline text-[12px] text-muted truncate">{t.appTagline}</span>
          </div>
          <div className="flex items-center gap-6">
            <Segmented
              value={lang}
              onChange={setLang}
              options={[
                { id: "bg", label: "БГ" },
                { id: "en", label: "EN" },
              ]}
            />
            <span className="w-px h-4 bg-rule-strong hidden sm:block" />
            <div className="hidden sm:block">
              <Segmented
                value={currency}
                onChange={setCurrency}
                options={[
                  { id: "EUR", label: "EUR" },
                  { id: "BGN", label: "BGN" },
                ]}
              />
            </div>
            <button
              onClick={() => setSyncOpen(true)}
              className="h-8 px-3.5 text-[12px] font-medium border border-ink hover:bg-ink hover:text-paper transition-colors"
            >
              {t.syncBtn} ↻
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-6 lg:px-10">
        {error && (
          <div className="mt-6 border-l-2 border-accent bg-accent-soft px-4 py-3 text-[13px] flex items-center justify-between">
            <span>{error}</span>
            <button onClick={loadData} className="underline underline-offset-2">
              Retry
            </button>
          </div>
        )}

        {/* ─────────────── Editorial headline ─────────────── */}
        <section className="grid grid-cols-12 gap-x-10 gap-y-6 pt-14 pb-12 border-b border-rule">
          <div className="col-span-12 lg:col-span-8">
            <div className="eyebrow">
              {t.overview}
              {asOf ? ` · ${lang === "bg" ? "данни към" : "data as of"} ${asOf}` : ""}
              {selectedOblastName ? ` · ${selectedOblastName}` : ""}
              {governanceLevel ? ` · ${getGovernanceLabel(governanceLevel, lang, true)}` : ""}
            </div>
            <h1 className="mt-5 text-[32px] md:text-[42px] lg:text-[50px] leading-[1.06] font-light tracking-[-0.025em] text-ink">
              <span className="font-medium tnum">
                {headlineSpend.value} {headlineSpend.unit}
              </span>{" "}
              {t.headlineA}{" "}
              <span className="font-medium tnum" style={{ color: C.accent }}>
                {flaggedShare}%
              </span>{" "}
              {t.headlineB}
            </h1>
          </div>
          <div className="col-span-12 lg:col-span-4 lg:pt-10">
            <p className="text-[13px] leading-[1.65] text-ink-2 max-w-[44ch]">{t.methodology}</p>
          </div>
        </section>

        {/* ─────────────── KPI strip ─────────────── */}
        <section className="border-b border-rule">
        <div className="-mx-5 grid grid-cols-2 md:grid-cols-5 gap-px bg-rule">
          {[
            {
              label: t.totalMonitored,
              parts: moneyParts(overview?.total_spend_eur, currency, lang),
              caption: `${overview?.total_projects ?? 0} ${t.projectsWord}`,
            },
            {
              label: t.flaggedSpend,
              parts: moneyParts(overview?.flagged_spend_eur, currency, lang),
              caption: `${overview?.flagged_projects_count ?? 0} ${t.flaggedWord} · ${flaggedShare}%`,
              accent: true,
            },
            {
              label: t.kssOverchargeCard,
              parts: moneyParts(overview?.total_kss_overcharge_eur, currency, lang),
              prefix: "+",
              caption:
                lang === "bg"
                  ? `${overview?.kss_audited_projects_count ?? 0} одитирани КСС`
                  : `${overview?.kss_audited_projects_count ?? 0} audited BoQs`,
              onClick: () => {
                setOnlyKss(true);
                setSortBy("overcharge_desc");
              },
            },
            {
              label: t.citizenGroundTruthCard,
              parts: { value: String(overview?.citizen_reports_total ?? 0), unit: "" },
              caption:
                lang === "bg"
                  ? `${overview?.citizen_alerts_total ?? 0} сигнала за нарушения`
                  : `${overview?.citizen_alerts_total ?? 0} problem reports`,
              onClick: () => setOnlyCitizen(true),
            },
            {
              label: t.singleBidderRate,
              parts: { value: String(overview?.single_bidder_rate_pct ?? 0).replace(".", lang === "bg" ? "," : "."), unit: "%" },
              caption: `${t.avgRiskScore} ${overview?.avg_risk_score ?? 0}/100`,
            },
          ].map((k) => (
            <div
              key={k.label}
              onClick={k.onClick}
              className={`bg-paper px-5 py-6 last:col-span-2 md:last:col-span-1 ${k.onClick ? "cursor-pointer group hover:bg-surface transition-colors" : ""}`}
            >
              <div className="eyebrow flex items-center gap-1.5">
                {k.label}
                {k.onClick && <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>}
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span
                  className="text-[30px] xl:text-[34px] leading-none font-light tracking-[-0.02em] tnum"
                  style={{ color: k.accent || k.prefix ? C.accent : C.ink }}
                >
                  {k.prefix}
                  {k.parts.value}
                </span>
                {k.parts.unit && <span className="text-[13px] text-muted">{k.parts.unit}</span>}
              </div>
              <div className="text-[12px] text-muted mt-2 tnum">{k.caption}</div>
            </div>
          ))}
        </div>
        </section>

        {/* ─────────────── Filter bar ─────────────── */}
        <section className="sticky top-14 z-20 bg-paper/95 backdrop-blur flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-3.5 border-b border-rule">
          <Segmented
            size="md"
            value={governanceLevel}
            onChange={setGovernanceLevel}
            options={[
              { id: "", label: t.allLevels },
              { id: "national", label: t.national },
              { id: "provincial", label: t.provincial },
              { id: "municipal", label: t.municipal },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            {[
              { on: onlyKss, set: setOnlyKss, label: t.lensKss, n: overview?.kss_audited_projects_count ?? 0 },
              { on: onlyCitizen, set: setOnlyCitizen, label: t.lensCitizen, n: overview?.citizen_reports_total ?? 0 },
            ].map((l) => (
              <button
                key={l.label}
                onClick={() => l.set(!l.on)}
                className={`h-7 px-3 text-[12px] border transition-colors inline-flex items-center gap-2 ${
                  l.on ? "bg-ink text-paper border-ink" : "border-rule-strong text-ink-2 hover:border-ink"
                }`}
              >
                {l.label}
                <span className={`tnum ${l.on ? "text-paper/70" : "text-faint"}`}>{l.n}</span>
              </button>
            ))}
            {selectedOblastName && (
              <button
                onClick={() => setSelectedOblast(null)}
                className="h-7 px-3 text-[12px] bg-ink text-paper inline-flex items-center gap-2"
              >
                {selectedOblastName} <span className="text-paper/70">✕</span>
              </button>
            )}
            {flagFilter && (
              <button
                onClick={() => setFlagFilter("")}
                className="h-7 px-3 text-[12px] bg-ink text-paper inline-flex items-center gap-2 max-w-[260px]"
              >
                <span className="truncate">
                  {shortFlag(
                    (lang === "bg"
                      ? topFlags.find((f) => f.code === flagFilter)?.title_bg
                      : topFlags.find((f) => f.code === flagFilter)?.title_en) || flagFilter
                  )}
                </span>
                <span className="text-paper/70">✕</span>
              </button>
            )}
            {anyFilter && (
              <button onClick={resetFilters} className="h-7 px-2 text-[12px] text-muted hover:text-ink underline underline-offset-4">
                {t.resetFilters}
              </button>
            )}
          </div>
        </section>

        {/* ─────────────── Map + analytics ─────────────── */}
        <section className="grid grid-cols-12 gap-x-12 gap-y-12 py-12 border-b border-rule">
          <div className="col-span-12 xl:col-span-8">
            <BulgariaOblastMap
              oblasts={oblasts}
              projects={projects}
              selectedOblast={selectedOblast}
              onSelectOblast={setSelectedOblast}
              onSelectProject={(p) =>
                openProject(p, p.citizen_alerts_count > 0 ? "ground_truth" : p.kss_overcharge_eur > 0 ? "kss" : "overview")
              }
              lang={lang}
              currency={currency}
            />
          </div>

          <aside className="col-span-12 xl:col-span-4 space-y-12">
            {/* Governance tiers */}
            <div>
              <SectionHead eyebrow={`02 — ${lang === "bg" ? "Нива" : "Tiers"}`} title={t.govBreakdownTitle} note={t.govBreakdownNote} />
              <div className="space-y-5">
                {(overview?.by_governance_level || []).map((g) => {
                  const active = governanceLevel === g.level;
                  const w = (g.total_eur / maxTierTotal) * 100;
                  const flaggedPct = g.total_eur > 0 ? (g.flagged_eur / g.total_eur) * 100 : 0;
                  return (
                    <button
                      key={g.level}
                      onClick={() => setGovernanceLevel(active ? "" : g.level)}
                      className={`block w-full text-left group ${governanceLevel && !active ? "opacity-45" : ""}`}
                    >
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span className={`${active ? "font-medium" : ""} group-hover:underline underline-offset-4`}>
                          {getGovernanceLabel(g.level, lang, true)}
                        </span>
                        <span className="tnum">{formatMoney(g.total_eur, currency, true)}</span>
                      </div>
                      <div className="mt-2 h-2.5 bg-sunk">
                        <div className="h-full flex" style={{ width: `${Math.max(2, w)}%` }}>
                          <div style={{ width: `${flaggedPct}%`, background: RISK_SCALE[3] }} />
                          <div className="flex-1" style={{ background: RISK_SCALE[1] }} />
                        </div>
                      </div>
                      <div className="flex justify-between text-[11.5px] text-muted mt-1.5 tnum">
                        <span>
                          <span style={{ color: RISK_SCALE[4] }} className="font-medium">
                            {Math.round(flaggedPct)}%
                          </span>{" "}
                          {lang === "bg" ? "под риск" : "at risk"} · {g.flagged_count}/{g.count} {t.projectsWord}
                        </span>
                        <span>
                          {lang === "bg" ? "индекс" : "index"} {g.avg_risk}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Red flag frequency */}
            <div>
              <SectionHead eyebrow={`03 — ${lang === "bg" ? "Сигнали" : "Signals"}`} title={t.topRedFlagsTitle} note={t.topRedFlagsNote} />
              <div className="divide-y divide-rule border-y border-rule">
                {topFlags.map((f) => {
                  const active = flagFilter === f.code;
                  return (
                    <button
                      key={f.code}
                      onClick={() => setFlagFilter(active ? "" : f.code)}
                      className={`w-full text-left py-2.5 group ${flagFilter && !active ? "opacity-45" : ""}`}
                    >
                      <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                        <span className={`truncate ${active ? "font-medium" : ""} group-hover:text-ink text-ink-2`}>
                          {shortFlag(lang === "bg" ? f.title_bg : f.title_en)}
                        </span>
                        <span className="tnum text-ink shrink-0">{f.count}</span>
                      </div>
                      <div className="mt-1.5 h-[3px] bg-sunk">
                        <div
                          className="h-full"
                          style={{ width: `${(f.count / maxFlagCount) * 100}%`, background: severityColor(f.severity) }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </section>

        {/* ─────────────── Authorities ─────────────── */}
        {overview && overview.top_flagged_authorities.length > 0 && (
          <section className="py-12 border-b border-rule">
            <SectionHead eyebrow={`04 — ${lang === "bg" ? "Възложители" : "Authorities"}`} title={t.topAuthoritiesTitle} />
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px] min-w-[720px]">
                <thead>
                  <tr className="border-b border-ink">
                    <th className="eyebrow text-left font-medium py-2 w-8">#</th>
                    <th className="eyebrow text-left font-medium py-2">{t.buyer}</th>
                    <th className="eyebrow text-left font-medium py-2">{lang === "bg" ? "Област" : "Province"}</th>
                    <th className="eyebrow text-left font-medium py-2">{lang === "bg" ? "Ниво" : "Level"}</th>
                    <th className="eyebrow text-right font-medium py-2">{lang === "bg" ? "Рискови" : "Flagged"}</th>
                    <th className="eyebrow text-right font-medium py-2">{t.colValue}</th>
                    <th className="eyebrow text-left font-medium py-2 pl-8 w-44">{lang === "bg" ? "Макс. индекс" : "Max index"}</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.top_flagged_authorities.slice(0, 6).map((a, i) => (
                    <tr
                      key={a.buyer_name}
                      onClick={() => setSearchQuery(searchQuery === a.buyer_name ? "" : a.buyer_name)}
                      className="border-b border-rule hover:bg-surface cursor-pointer transition-colors"
                    >
                      <td className="py-3 text-muted tnum">{String(i + 1).padStart(2, "0")}</td>
                      <td className="py-3 pr-4 font-medium">{a.buyer_name}</td>
                      <td className="py-3 text-ink-2">{lang === "bg" ? a.oblast_name_bg : a.oblast_name_en}</td>
                      <td className="py-3 text-ink-2">{getGovernanceLabel(a.governance_level, lang)}</td>
                      <td className="py-3 text-right tnum">
                        {a.flagged_count}
                        <span className="text-faint">/{a.count}</span>
                      </td>
                      <td className="py-3 text-right tnum">{formatMoney(a.total_eur, currency, true)}</td>
                      <td className="py-3 pl-8">
                        <div className="flex items-center gap-3">
                          <div className="flex-1">
                            <ScoreBar score={a.max_risk} />
                          </div>
                          <span className="tnum w-7 text-right" style={{ color: riskTextColor(a.max_risk) }}>
                            {a.max_risk}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ─────────────── Contract register ─────────────── */}
        <section className="py-12">
          <SectionHead
            eyebrow={`05 — ${lang === "bg" ? "Регистър" : "Register"}`}
            title={t.explorerTitle}
            note={`${totalProjects} ${t.projectsWord}`}
          />

          <div className="flex flex-wrap items-end gap-x-8 gap-y-3 mb-6">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="field flex-1 min-w-[260px]"
            />
            <select value={workCategory} onChange={(e) => setWorkCategory(e.target.value)} className="field !w-[190px]">
              <option value="">{t.allCategories}</option>
              {["road_infrastructure", "water_sewage", "buildings_schools", "parks_urban", "energy_grid", "other_construction"].map((c) => (
                <option key={c} value={c}>
                  {getCategoryLabel(c, lang)}
                </option>
              ))}
            </select>
            <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="field !w-[190px]">
              <option value="">{t.allRisks}</option>
              <option value="flagged">{t.flaggedOnly}</option>
              <option value="critical">{t.critical}</option>
              <option value="high">{t.high}</option>
              <option value="medium">{t.medium}</option>
              <option value="low">{t.low}</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="field !w-[190px]">
              <option value="risk_desc">{t.sortByRisk}</option>
              <option value="overcharge_desc">{t.sortByOvercharge}</option>
              <option value="value_desc">{t.sortByValue}</option>
              <option value="date_desc">{t.sortByDate}</option>
            </select>
          </div>

          {/* Column header */}
          <div className="hidden lg:grid grid-cols-[72px_minmax(0,1fr)_150px_210px] gap-6 border-b border-ink pb-2">
            <span className="eyebrow">{t.colRisk}</span>
            <span className="eyebrow">{t.colProject}</span>
            <span className="eyebrow text-right">{t.colValue}</span>
            <span className="eyebrow text-right">{t.colEvidence}</span>
          </div>

          {loading && projects.length === 0 ? (
            <div className="py-16 text-center text-[13px] text-muted">{lang === "bg" ? "Зареждане…" : "Loading…"}</div>
          ) : projects.length === 0 ? (
            <div className="py-16 text-center text-[13px] text-muted">
              {lang === "bg" ? "Няма поръчки, отговарящи на филтрите." : "No contracts match the current filters."}
            </div>
          ) : (
            <div className={`divide-y divide-rule ${loading ? "opacity-60" : ""} transition-opacity`}>
              {projects.map((p) => (
                <article
                  key={p.id}
                  onClick={() => openProject(p)}
                  className="grid grid-cols-[56px_minmax(0,1fr)] lg:grid-cols-[72px_minmax(0,1fr)_150px_210px] gap-x-6 gap-y-3 py-5 cursor-pointer group hover:bg-surface transition-colors -mx-3 px-3"
                >
                  {/* Risk */}
                  <div className="pt-0.5">
                    <div className="text-[24px] leading-none font-light tnum" style={{ color: riskTextColor(p.risk_score) }}>
                      {p.risk_score}
                    </div>
                    <div className="mt-2 w-10">
                      <ScoreBar score={p.risk_score} />
                    </div>
                  </div>

                  {/* Contract */}
                  <div className="min-w-0">
                    <div className="eyebrow flex flex-wrap gap-x-2">
                      <span>{getGovernanceLabel(p.governance_level, lang)}</span>
                      <span className="text-faint">/</span>
                      <span>{lang === "bg" ? p.oblast_name_bg : p.oblast_name_en}</span>
                      <span className="text-faint">/</span>
                      <span>{getCategoryLabel(p.work_category, lang)}</span>
                      {p.publication_date && (
                        <>
                          <span className="text-faint">/</span>
                          <span className="tnum">{p.publication_date}</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-[15px] leading-snug font-medium text-ink group-hover:underline underline-offset-4 decoration-1 line-clamp-2">
                      {lang === "en" && p.title_en ? p.title_en : p.title_bg}
                    </h3>
                    <div className="mt-1.5 text-[12.5px] text-muted truncate">
                      {p.buyer_name}
                      {p.winner_name && (
                        <>
                          <span className="mx-1.5 text-faint">→</span>
                          <span className="text-ink-2">{p.winner_name}</span>
                        </>
                      )}
                    </div>
                    {p.flags.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
                        {p.flags.slice(0, 4).map((f, i) => (
                          <span key={`${f.code}-${i}`} className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-2">
                            <span className="w-1.5 h-1.5 inline-block" style={{ background: severityColor(f.severity) }} />
                            {shortFlag(lang === "bg" ? f.title_bg : f.title_en)}
                          </span>
                        ))}
                        {p.flags.length > 4 && <span className="text-[11.5px] text-faint">+{p.flags.length - 4}</span>}
                      </div>
                    )}
                  </div>

                  {/* Value */}
                  <div className="col-start-2 lg:col-start-auto lg:text-right">
                    <div className="text-[15px] tnum">{formatMoney(p.effective_value_eur, currency)}</div>
                    <div className="text-[11.5px] text-muted tnum mt-0.5">
                      {p.bids_count != null ? (
                        <span style={{ color: p.bids_count === 1 ? C.accent : undefined }}>
                          {p.bids_count === 1 ? t.singleBid : `${p.bids_count} ${t.bids}`}
                        </span>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </div>
                  </div>

                  {/* Evidence */}
                  <div className="col-start-2 lg:col-start-auto flex lg:justify-end items-start gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openProject(p, "kss");
                      }}
                      className={`h-7 px-2.5 text-[11.5px] border tnum transition-colors ${
                        p.kss_overcharge_eur > 0
                          ? "border-accent text-accent hover:bg-accent hover:text-surface"
                          : p.kss_items_count > 0
                          ? "border-rule-strong text-ok hover:border-ink"
                          : "border-rule-strong text-muted hover:border-ink hover:text-ink"
                      }`}
                    >
                      {lang === "bg" ? "КСС" : "BoQ"}{" "}
                      {p.kss_overcharge_eur > 0
                        ? `+${formatMoney(p.kss_overcharge_eur, currency, true)}`
                        : p.kss_items_count > 0
                        ? "✓"
                        : "+"}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openProject(p, "ground_truth");
                      }}
                      className={`h-7 px-2.5 text-[11.5px] border tnum transition-colors ${
                        p.citizen_alerts_count > 0
                          ? "border-accent text-accent hover:bg-accent hover:text-surface"
                          : p.citizen_reports_count > 0
                          ? "border-rule-strong text-ok hover:border-ink"
                          : "border-rule-strong text-muted hover:border-ink hover:text-ink"
                      }`}
                    >
                      {lang === "bg" ? "Терен" : "Site"} {p.citizen_reports_count > 0 ? p.citizen_reports_count : "+"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* ─────────────── Footer ─────────────── */}
        <footer className="border-t border-ink py-8 mb-6 flex flex-wrap items-start justify-between gap-6 text-[11.5px] text-muted">
          <div>
            <div className="text-[13px] font-semibold text-ink tracking-[-0.01em]">
              {t.appTitle}
              <span className="text-accent">.</span>
            </div>
            <p className="mt-1 max-w-[60ch]">{t.sources}</p>
          </div>
          <p className="max-w-[48ch]">
            {lang === "bg"
              ? "Индексът на риска е аналитичен инструмент. Сигналите изискват проверка и не представляват обвинение в нарушение."
              : "The risk index is an analytical tool. Signals warrant verification and do not constitute an allegation of wrongdoing."}
          </p>
        </footer>
      </main>

      <ProjectAuditDrawer
        key={`${activeProject?.id ?? "none"}-${drawerTab}`}
        project={activeProject}
        initialTab={drawerTab}
        onClose={() => setActiveProject(null)}
        onUpdated={handleProjectUpdated}
        lang={lang}
        currency={currency}
        apiBase={API_BASE}
      />

      <SyncUploadModal open={syncOpen} onClose={() => setSyncOpen(false)} onSynced={loadData} lang={lang} apiBase={API_BASE} />
    </div>
  );
}
