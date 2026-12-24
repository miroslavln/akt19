"use client";

import React, { useCallback, useEffect, useState } from "react";
import BulgariaOblastMap from "@/components/BulgariaOblastMap";
import ProjectAuditDrawer from "@/components/ProjectAuditDrawer";
import SyncUploadModal from "@/components/SyncUploadModal";
import {
  formatMoney,
  getCategoryLabel,
  getGovernanceLabel,
  getVerdictLabel,
  LABELS,
} from "@/lib/i18n";
import {
  CurrencyMode,
  Lang,
  OblastStat,
  OverviewData,
  Project,
} from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export default function DashboardPage() {
  const [lang, setLang] = useState<Lang>("bg");
  const [currency, setCurrency] = useState<CurrencyMode>("EUR");

  // Filters
  const [governanceLevel, setGovernanceLevel] = useState<string>("");
  const [selectedOblast, setSelectedOblast] = useState<string | null>(null);
  const [workCategory, setWorkCategory] = useState<string>("");
  const [riskFilter, setRiskFilter] = useState<string>("");
  const [flagFilter, setFlagFilter] = useState<string>("");
  const [onlyKss, setOnlyKss] = useState<boolean>(false);
  const [onlyCitizen, setOnlyCitizen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<string>("risk_desc");

  // Data state
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [oblasts, setOblasts] = useState<OblastStat[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [totalProjects, setTotalProjects] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [drawerTab, setDrawerTab] = useState<"overview" | "kss" | "ground_truth">("overview");
  const [syncOpen, setSyncOpen] = useState<boolean>(false);

  const t = LABELS[lang];

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ovParams = new URLSearchParams();
      if (governanceLevel) ovParams.set("governance_level", governanceLevel);
      if (selectedOblast) ovParams.set("oblast_code", selectedOblast);

      const obParams = new URLSearchParams();
      if (governanceLevel) obParams.set("governance_level", governanceLevel);

      const prParams = new URLSearchParams();
      if (governanceLevel) prParams.set("governance_level", governanceLevel);
      if (selectedOblast) prParams.set("oblast_code", selectedOblast);
      if (workCategory) prParams.set("work_category", workCategory);
      if (riskFilter) prParams.set("risk_level", riskFilter);
      if (flagFilter) prParams.set("flag_code", flagFilter);
      if (onlyKss) prParams.set("has_kss", "true");
      if (onlyCitizen) prParams.set("has_citizen_reports", "true");
      if (searchQuery.trim()) prParams.set("search", searchQuery.trim());
      prParams.set("sort_by", sortBy);
      prParams.set("limit", "100");

      const [ovRes, obRes, prRes] = await Promise.all([
        fetch(`${API_BASE}/api/overview?${ovParams.toString()}`),
        fetch(`${API_BASE}/api/oblasts?${obParams.toString()}`),
        fetch(`${API_BASE}/api/projects?${prParams.toString()}`),
      ]);

      if (!ovRes.ok || !obRes.ok || !prRes.ok) {
        throw new Error("Backend API unreachable at " + API_BASE);
      }

      const [ovJson, obJson, prJson] = await Promise.all([
        ovRes.json(),
        obRes.json(),
        prRes.json(),
      ]);

      setOverview(ovJson);
      setOblasts(obJson);
      setProjects(prJson.items || []);
      setTotalProjects(prJson.total || 0);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [
    governanceLevel,
    selectedOblast,
    workCategory,
    riskFilter,
    flagFilter,
    onlyKss,
    onlyCitizen,
    searchQuery,
    sortBy,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  function handleProjectUpdated(updated: Project) {
    setActiveProject(updated);
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    loadData();
  }

  function openProjectWithTab(proj: Project, tab: "overview" | "kss" | "ground_truth" = "overview") {
    setDrawerTab(tab);
    setActiveProject(proj);
  }

  const flaggedSharePct =
    overview && overview.total_spend_eur > 0
      ? Math.round((overview.flagged_spend_eur / overview.total_spend_eur) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur-md border-b border-slate-800">
        <div className="h-1 w-full flex">
          <div className="flex-1 bg-slate-100" />
          <div className="flex-1 bg-emerald-600" />
          <div className="flex-1 bg-rose-600" />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="px-2.5 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-rose-600 flex items-center justify-center font-black text-white text-sm shadow-lg tracking-tight">
              АКТ 19
            </div>
            <div>
              <h1 className="text-lg font-bold text-white tracking-tight">
                {t.appTitle}
              </h1>
              <p className="text-xs text-slate-400 hidden sm:block">
                {t.appSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-lg bg-slate-900 p-0.5 border border-slate-800 text-xs font-semibold">
              <button
                onClick={() => setCurrency("EUR")}
                className={`px-2.5 py-1 rounded-md transition ${
                  currency === "EUR" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                EUR €
              </button>
              <button
                onClick={() => setCurrency("BGN")}
                className={`px-2.5 py-1 rounded-md transition ${
                  currency === "BGN" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                BGN лв.
              </button>
            </div>

            <div className="inline-flex rounded-lg bg-slate-900 p-0.5 border border-slate-800 text-xs font-semibold">
              <button
                onClick={() => setLang("bg")}
                className={`px-2.5 py-1 rounded-md transition ${
                  lang === "bg" ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                БГ
              </button>
              <button
                onClick={() => setLang("en")}
                className={`px-2.5 py-1 rounded-md transition ${
                  lang === "en" ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                EN
              </button>
            </div>

            <button
              onClick={() => setSyncOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow transition"
            >
              ↻ {t.syncBtn}
            </button>
          </div>
        </div>

        {/* Governance Level & Special Lens Filter Bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "", label: t.allLevels },
              { id: "national", label: `🏛️ ${t.national}` },
              { id: "provincial", label: `🗺️ ${t.provincial}` },
              { id: "municipal", label: `🏙️ ${t.municipal}` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setGovernanceLevel(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                  governanceLevel === tab.id
                    ? "bg-white text-slate-950 border-white"
                    : "bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setOnlyKss((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                onlyKss
                  ? "bg-rose-600 text-white border-rose-500"
                  : "bg-slate-900 text-rose-300 border-rose-500/30 hover:border-rose-500/60"
              }`}
            >
              📋 {lang === "bg" ? "С КСС Одит" : "BoQ (КСС) Audited"} ({overview?.kss_audited_projects_count ?? 0})
            </button>
            <button
              onClick={() => setOnlyCitizen((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                onlyCitizen
                  ? "bg-amber-600 text-white border-amber-500"
                  : "bg-slate-900 text-amber-300 border-amber-500/30 hover:border-amber-500/60"
              }`}
            >
              📸 {lang === "bg" ? "Снимки от терен" : "Citizen Site Photos"} ({overview?.citizen_reports_total ?? 0})
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {error && (
          <div className="bg-red-950/60 border border-red-500/50 rounded-xl p-4 text-sm text-red-200 flex items-center justify-between">
            <span>⚠️ {error}</span>
            <button
              onClick={loadData}
              className="px-3 py-1 rounded bg-red-600 text-white text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5 Executive KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="text-xs text-slate-400 font-medium">{t.totalMonitored}</div>
            <div className="text-2xl font-extrabold text-white mt-1">
              {overview ? formatMoney(overview.total_spend_eur, currency, true) : "—"}
            </div>
            <div className="text-xs text-slate-400 mt-1 flex items-center justify-between">
              <span>
                {overview
                  ? formatMoney(overview.total_spend_eur, currency === "EUR" ? "BGN" : "EUR", true)
                  : ""}
              </span>
              <span className="text-slate-300 font-medium">
                {overview?.total_projects ?? 0} {t.projectsWord}
              </span>
            </div>
          </div>

          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl p-4">
            <div className="text-xs text-rose-300 font-medium">{t.flaggedSpend}</div>
            <div className="text-2xl font-extrabold text-rose-400 mt-1">
              {overview ? formatMoney(overview.flagged_spend_eur, currency, true) : "—"}
            </div>
            <div className="text-xs text-slate-400 mt-1 flex items-center justify-between">
              <span>{flaggedSharePct}% {lang === "bg" ? "под риск" : "at risk"}</span>
              <span className="text-rose-300 font-semibold">
                {overview?.flagged_projects_count ?? 0} {t.flaggedWord}
              </span>
            </div>
          </div>

          <div
            onClick={() => {
              setOnlyKss((v) => !v);
              setSortBy("overcharge_desc");
            }}
            className="bg-slate-900 border border-rose-500/40 hover:border-rose-400 rounded-2xl p-4 cursor-pointer transition"
          >
            <div className="text-xs text-rose-200 font-medium">📋 {t.kssOverchargeCard}</div>
            <div className="text-2xl font-extrabold text-rose-300 mt-1">
              +{overview ? formatMoney(overview.total_kss_overcharge_eur, currency, true) : "—"}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              {overview?.kss_audited_projects_count ?? 0}{" "}
              {lang === "bg" ? "одитирани КСС таблици" : "audited BoQ schedules"}
            </div>
          </div>

          <div
            onClick={() => setOnlyCitizen((v) => !v)}
            className="bg-slate-900 border border-amber-500/40 hover:border-amber-400 rounded-2xl p-4 cursor-pointer transition"
          >
            <div className="text-xs text-amber-200 font-medium">📸 {t.citizenGroundTruthCard}</div>
            <div className="text-2xl font-extrabold text-amber-300 mt-1">
              {overview?.citizen_reports_total ?? 0}{" "}
              <span className="text-sm font-semibold text-rose-400">
                ({overview?.citizen_alerts_total ?? 0} {lang === "bg" ? "сигнала" : "alerts"})
              </span>
            </div>
            <div className="text-xs text-slate-400 mt-1">
              {lang === "bg" ? "Геомаркирани снимки от граждани" : "Geotagged citizen photo checks"}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="text-xs text-slate-400 font-medium">{t.singleBidderRate}</div>
            <div className="text-2xl font-extrabold text-white mt-1">
              {overview ? `${overview.single_bidder_rate_pct}%` : "—"}
            </div>
            <div className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
              <span className="text-red-400 font-semibold">
                {overview?.by_risk_level.critical ?? 0} {lang === "bg" ? "критични" : "crit"}
              </span>
              <span>·</span>
              <span>
                {lang === "bg" ? "Риск" : "Avg"} {overview?.avg_risk_score ?? 0}/100
              </span>
            </div>
          </div>
        </section>

        {/* Map + Governance & Red Flag Analytics */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7">
            <BulgariaOblastMap
              oblasts={oblasts}
              projects={projects}
              selectedOblast={selectedOblast}
              onSelectOblast={setSelectedOblast}
              onSelectProject={(proj) =>
                openProjectWithTab(
                  proj,
                  proj.citizen_alerts_count > 0
                    ? "ground_truth"
                    : proj.kss_overcharge_eur > 0
                    ? "kss"
                    : "overview"
                )
              }
              lang={lang}
              currency={currency}
            />
          </div>

          <div className="lg:col-span-5 flex flex-col gap-5">
            {/* Governance Tier Breakdown */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3.5">
              <h2 className="text-base font-semibold text-white">
                {t.govBreakdownTitle}
              </h2>
              <div className="space-y-3">
                {(overview?.by_governance_level || []).map((g) => {
                  const pctFlagged =
                    g.total_eur > 0 ? Math.round((g.flagged_eur / g.total_eur) * 100) : 0;
                  const isActive = governanceLevel === g.level;
                  return (
                    <div
                      key={g.level}
                      onClick={() => setGovernanceLevel(isActive ? "" : g.level)}
                      className={`p-3 rounded-xl border cursor-pointer transition ${
                        isActive
                          ? "bg-slate-800 border-white/60"
                          : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">
                          {getGovernanceLabel(g.level, lang)}{" "}
                          <span className="text-slate-400 font-normal">({g.count})</span>
                        </span>
                        <span className="font-bold text-emerald-300">
                          {formatMoney(g.total_eur, currency, true)}
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 h-2 rounded-full mt-2 overflow-hidden">
                        <div
                          className="bg-rose-500 h-full rounded-full"
                          style={{ width: `${Math.min(100, pctFlagged)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                        <span>
                          {g.flagged_count} {t.flaggedWord} ({pctFlagged}%{" "}
                          {lang === "bg" ? "под риск" : "at risk"})
                        </span>
                        <span>
                          {lang === "bg" ? "Ср. риск:" : "Avg risk:"} {g.avg_risk}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Red Flag Patterns */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 flex-1">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">
                  {t.topRedFlagsTitle}
                </h2>
                {flagFilter && (
                  <button
                    onClick={() => setFlagFilter("")}
                    className="text-xs text-rose-300 hover:underline"
                  >
                    ✕ {lang === "bg" ? "Изчисти" : "Clear"}
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {(overview?.top_red_flags || []).slice(0, 6).map((rf) => {
                  const active = flagFilter === rf.code;
                  return (
                    <button
                      key={rf.code}
                      onClick={() => setFlagFilter(active ? "" : rf.code)}
                      className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition ${
                        active
                          ? "bg-rose-500/20 border-rose-400 text-white"
                          : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <span className="truncate font-medium">
                        🚩 {lang === "bg" ? rf.title_bg : rf.title_en}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 text-rose-300">
                        {rf.count} · {formatMoney(rf.affected_eur, currency, true)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Contract Explorer */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                {t.explorerTitle}
              </h2>
              <p className="text-xs text-slate-400">
                {totalProjects} {t.projectsWord}
                {selectedOblast ? ` · ${selectedOblast}` : ""}
                {onlyKss ? " · КСС" : ""}
                {onlyCitizen ? " · GPS Снимки" : ""}
              </p>
            </div>

            {(selectedOblast || governanceLevel || workCategory || riskFilter || flagFilter || onlyKss || onlyCitizen || searchQuery) && (
              <button
                onClick={() => {
                  setSelectedOblast(null);
                  setGovernanceLevel("");
                  setWorkCategory("");
                  setRiskFilter("");
                  setFlagFilter("");
                  setOnlyKss(false);
                  setOnlyCitizen(false);
                  setSearchQuery("");
                }}
                className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                ✕ {lang === "bg" ? "Изчисти всички филтри" : "Reset All Filters"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />

            <select
              value={workCategory}
              onChange={(e) => setWorkCategory(e.target.value)}
              className="lg:col-span-3 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="">{t.allCategories}</option>
              <option value="road_infrastructure">{t.cat_road_infrastructure}</option>
              <option value="water_sewage">{t.cat_water_sewage}</option>
              <option value="buildings_schools">{t.cat_buildings_schools}</option>
              <option value="parks_urban">{t.cat_parks_urban}</option>
              <option value="energy_grid">{t.cat_energy_grid}</option>
              <option value="other_construction">{t.cat_other_construction}</option>
            </select>

            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="lg:col-span-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="">{t.allRisks}</option>
              <option value="flagged">{t.flaggedOnly}</option>
              <option value="critical">{t.critical}</option>
              <option value="high">{t.high}</option>
              <option value="medium">{t.medium}</option>
              <option value="low">{t.low}</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="lg:col-span-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="risk_desc">{t.sortByRisk}</option>
              <option value="overcharge_desc">{t.sortByOvercharge}</option>
              <option value="value_desc">{t.sortByValue}</option>
              <option value="date_desc">{t.sortByDate}</option>
            </select>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">
              {lang === "bg" ? "Зареждане..." : "Loading..."}
            </div>
          ) : projects.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              {lang === "bg" ? "Няма намерени поръчки." : "No matching contracts."}
            </div>
          ) : (
            <div className="space-y-3">
              {projects.map((p) => {
                const scoreColor =
                  p.risk_level === "critical"
                    ? "bg-red-600 text-white"
                    : p.risk_level === "high"
                    ? "bg-orange-600 text-white"
                    : p.risk_level === "medium"
                    ? "bg-amber-600 text-white"
                    : "bg-emerald-600 text-white";

                return (
                  <div
                    key={p.id}
                    onClick={() => openProjectWithTab(p, "overview")}
                    className="bg-slate-950/85 hover:bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-xl p-4 cursor-pointer transition flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 flex-1 min-w-0">
                      <div
                        className={`w-12 h-12 shrink-0 rounded-xl flex flex-col items-center justify-center font-extrabold text-sm shadow ${scoreColor}`}
                      >
                        <span>{p.risk_score}</span>
                        <span className="text-[9px] font-medium opacity-85">/100</span>
                      </div>

                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
                            {getGovernanceLabel(p.governance_level, lang)}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-blue-300 font-medium">
                            {lang === "bg" ? p.oblast_name_bg : p.oblast_name_en}
                          </span>
                          {p.latitude && p.longitude && (
                            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 font-mono">
                              📍 {p.latitude.toFixed(3)}, {p.longitude.toFixed(3)}
                            </span>
                          )}
                          <span className="text-slate-500">· {p.publication_date || "—"}</span>
                        </div>

                        <h3 className="text-sm font-bold text-white leading-snug line-clamp-2">
                          {lang === "en" && p.title_en ? p.title_en : p.title_bg}
                        </h3>

                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            <strong className="text-slate-300">{t.buyer}:</strong> {p.buyer_name}
                          </span>
                          {p.winner_name && (
                            <span>
                              <strong className="text-slate-300">{t.winner}:</strong>{" "}
                              <span className="text-amber-300">{p.winner_name}</span>
                            </span>
                          )}
                        </div>

                        {p.flags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {p.flags.slice(0, 4).map((fl, i) => (
                              <span
                                key={`${fl.code}-${i}`}
                                className="text-[11px] px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/30"
                              >
                                🚩 {lang === "bg" ? fl.title_bg : fl.title_en}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right Column: Value + Quick Action Buttons into KSS & Citizen Photo Tabs */}
                    <div className="shrink-0 flex flex-row lg:flex-col items-center lg:items-end justify-between gap-2 border-t lg:border-t-0 border-slate-800/80 pt-3 lg:pt-0">
                      <div className="lg:text-right">
                        <div className="text-base font-extrabold text-emerald-400">
                          {formatMoney(p.effective_value_eur, currency)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {formatMoney(p.effective_value_eur, currency === "EUR" ? "BGN" : "EUR")}
                          {p.bids_count != null && (
                            <span
                              className={
                                p.bids_count === 1
                                  ? "text-rose-400 font-semibold ml-1.5"
                                  : "text-slate-300 ml-1.5"
                              }
                            >
                              · {p.bids_count} {p.bids_count === 1 ? t.singleBid : t.bids}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openProjectWithTab(p, "kss");
                          }}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border transition ${
                            p.kss_overcharge_eur > 0
                              ? "bg-rose-600/25 text-rose-200 border-rose-500/50 hover:bg-rose-600/40"
                              : p.kss_items_count > 0
                              ? "bg-emerald-600/20 text-emerald-200 border-emerald-500/40"
                              : "bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500"
                          }`}
                        >
                          📋{" "}
                          {p.kss_overcharge_eur > 0
                            ? `КСС +${formatMoney(p.kss_overcharge_eur, currency, true)}`
                            : p.kss_items_count > 0
                            ? lang === "bg"
                              ? "КСС в норма"
                              : "BoQ OK"
                            : lang === "bg"
                            ? "Качи КСС"
                            : "Audit BoQ"}
                        </button>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openProjectWithTab(p, "ground_truth");
                          }}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border transition ${
                            p.citizen_alerts_count > 0
                              ? "bg-amber-500/25 text-amber-200 border-amber-400/60 hover:bg-amber-500/40"
                              : p.citizen_reports_count > 0
                              ? "bg-emerald-600/20 text-emerald-200 border-emerald-500/40"
                              : "bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500"
                          }`}
                        >
                          📸{" "}
                          {p.citizen_reports_count > 0
                            ? `${p.citizen_reports_count} ${lang === "bg" ? "терен" : "photos"}`
                            : lang === "bg"
                            ? "Снимка / GPS"
                            : "Add Photo"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <ProjectAuditDrawer
        project={activeProject}
        initialTab={drawerTab}
        onClose={() => setActiveProject(null)}
        onUpdated={handleProjectUpdated}
        lang={lang}
        currency={currency}
        apiBase={API_BASE}
      />

      <SyncUploadModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        onSynced={loadData}
        lang={lang}
        apiBase={API_BASE}
      />
    </div>
  );
}
