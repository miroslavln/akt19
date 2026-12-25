"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import BulgariaOblastMap from "@/components/BulgariaOblastMap";
import ForensicInvestigations from "@/components/ForensicInvestigations";
import LeadershipTimeline from "@/components/LeadershipTimeline";
import ProjectAuditDrawer from "@/components/ProjectAuditDrawer";
import AboutDataModal from "@/components/AboutDataModal";
import { ScoreBar, SectionHead, Segmented } from "@/components/ui";
import { computeOblastStats, computeOverview, filterRows, loadChronology, loadForensics, loadIndex } from "@/lib/data";
import { formatMoney, getCategoryLabel, getGovernanceLabel, LABELS, moneyParts } from "@/lib/i18n";
import { C, riskTextColor, RISK_SCALE, severityColor } from "@/lib/palette";
import { ChronologyData, DataIndex, ForensicsData, Lang, OblastStat, OverviewData, ProjectRow } from "@/lib/types";

type DrawerTab = "overview" | "kss";

/** Data pre-computed at build time and rendered into the HTML for an instant first screen. */
export interface InitialData {
  generated_at: string;
  demo: boolean;
  window: DataIndex["window"];
  total: number;
  overview: OverviewData;
  oblastStats: OblastStat[];
  topRows: ProjectRow[];
}

const PAGE_SIZE = 40;
const MAX_PINS = 250;

function shortFlag(title: string) {
  return title.split("(")[0].split(":")[0].trim();
}

function formatDate(iso: string, lang: Lang) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const months =
    lang === "bg"
      ? ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"]
      : ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const s = `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return lang === "bg" ? `${s} г.` : s;
}

export default function Dashboard({ initial }: { initial: InitialData | null }) {
  const [lang, setLang] = useState<Lang>("bg");

  const [governanceLevel, setGovernanceLevel] = useState("");
  const [selectedOblast, setSelectedOblast] = useState<string | null>(null);
  const [workCategory, setWorkCategory] = useState("");
  const [riskFilter, setRiskFilter] = useState("");
  const [flagFilter, setFlagFilter] = useState("");
  const [officialFilter, setOfficialFilter] = useState<string | null>(null);
  const [onlyKss, setOnlyKss] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("risk_desc");
  const [visible, setVisible] = useState(PAGE_SIZE);

  const [index, setIndex] = useState<DataIndex | null>(null);
  const [chronology, setChronology] = useState<ChronologyData | null>(null);
  const [forensics, setForensics] = useState<ForensicsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeRow, setActiveRow] = useState<ProjectRow | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");
  const [aboutOpen, setAboutOpen] = useState(false);

  const t = LABELS[lang];

  const initialVer = initial?.generated_at;
  useEffect(() => {
    let alive = true;
    loadIndex(initialVer)
      .then((d) => alive && setIndex(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Failed to load data"));
    loadChronology(initialVer).then((c) => alive && setChronology(c));
    loadForensics(initialVer).then((f) => alive && setForensics(f));
    return () => {
      alive = false;
    };
  }, [initialVer]);

  // ── Derived data (everything is computed in the browser from one static file) ──
  const all = index?.projects ?? null;

  const filtered = useMemo(
    () =>
      all
        ? filterRows(all, {
            governanceLevel,
            oblast: selectedOblast,
            workCategory,
            risk: riskFilter,
            flag: flagFilter,
            officialId: officialFilter,
            onlyKss,
            search: searchQuery,
            sortBy,
          })
        : initial?.topRows ?? [],
    [all, initial, governanceLevel, selectedOblast, workCategory, riskFilter, flagFilter, officialFilter, onlyKss, searchQuery, sortBy]
  );

  const overview = useMemo(() => {
    if (!all) return initial?.overview ?? null;
    return computeOverview(
      all.filter(
        (p) => (!governanceLevel || p.governance_level === governanceLevel) && (!selectedOblast || p.oblast_code === selectedOblast)
      )
    );
  }, [all, initial, governanceLevel, selectedOblast]);

  const oblasts = useMemo(() => {
    if (!index) return initial?.oblastStats ?? [];
    return computeOblastStats(
      index.projects.filter((p) => !governanceLevel || p.governance_level === governanceLevel),
      index.oblasts
    );
  }, [index, initial, governanceLevel]);

  const pins = useMemo(
    () => (all ? [...filtered].sort((a, b) => b.risk_score - a.risk_score).slice(0, MAX_PINS) : []),
    [all, filtered]
  );

  const liveOfficialIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of index?.projects ?? []) {
      if (p.official_id) ids.add(p.official_id);
    }
    return ids;
  }, [index]);

  const totalCount = all ? filtered.length : initial?.total ?? 0;
  const meta = index ?? initial;

  // Reset pagination whenever the filters change
  const filterKey = `${governanceLevel}|${selectedOblast}|${workCategory}|${riskFilter}|${flagFilter}|${officialFilter}|${onlyKss}|${searchQuery}|${sortBy}`;
  const [lastKey, setLastKey] = useState(filterKey);
  if (lastKey !== filterKey) {
    setLastKey(filterKey);
    setVisible(PAGE_SIZE);
  }

  const openRow = useCallback((p: ProjectRow, tab: DrawerTab = "overview") => {
    setDrawerTab(tab);
    setActiveRow(p);
  }, []);
  const closeDrawer = useCallback(() => setActiveRow(null), []);

  const openContractById = useCallback(
    (externalId: string) => {
      const found = (all || initial?.topRows || []).find((r) => r.external_id === externalId);
      if (found) openRow(found, "overview");
    },
    [all, initial, openRow]
  );

  const filterAndScrollToRegister = useCallback((term: string) => {
    setSelectedOblast(null);
    setGovernanceLevel("");
    setWorkCategory("");
    setRiskFilter("");
    setFlagFilter("");
    setOfficialFilter(null);
    setOnlyKss(false);
    setSearchQuery(term);
    document.getElementById("register")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const anyFilter = !!selectedOblast || !!governanceLevel || !!workCategory || !!riskFilter || !!flagFilter || !!officialFilter || onlyKss || !!searchQuery;
  function resetFilters() {
    setSelectedOblast(null);
    setGovernanceLevel("");
    setWorkCategory("");
    setRiskFilter("");
    setFlagFilter("");
    setOfficialFilter(null);
    setOnlyKss(false);
    setSearchQuery("");
  }

  const flaggedShare = overview && overview.total_spend_eur > 0 ? Math.round((overview.flagged_spend_eur / overview.total_spend_eur) * 100) : 0;
  const headlineSpend = moneyParts(overview?.total_spend_eur, lang);
  const selectedOblastName = selectedOblast
    ? oblasts.find((o) => o.oblast_code === selectedOblast)?.[lang === "bg" ? "name_bg" : "name_en"]
    : null;
  const maxTierTotal = Math.max(1, ...(overview?.by_governance_level || []).map((g) => g.total_eur));
  const topFlags = (overview?.top_red_flags || []).slice(0, 7);
  const maxFlagCount = Math.max(1, ...topFlags.map((f) => f.count));
  const interactive = !!all; // filters need the full index

  const kpis = [
    {
      label: t.totalMonitored,
      parts: moneyParts(overview?.total_spend_eur, lang),
      caption: `${(overview?.total_projects ?? 0).toLocaleString("bg-BG")} ${t.projectsWord}`,
    },
    {
      label: t.flaggedSpend,
      parts: moneyParts(overview?.flagged_spend_eur, lang),
      caption: `${(overview?.flagged_projects_count ?? 0).toLocaleString("bg-BG")} ${t.flaggedWord} · ${flaggedShare}%`,
      color: C.accent,
    },
    {
      label: t.criticalCount,
      parts: { value: (overview?.by_risk_level.critical ?? 0).toLocaleString("bg-BG"), unit: t.projectsWord },
      caption: `${t.avgRiskScore} ${String(overview?.avg_risk_score ?? 0).replace(".", lang === "bg" ? "," : ".")}/100`,
      color: RISK_SCALE[4],
      onClick: () => setRiskFilter("critical"),
    },
    {
      label: t.singleBidderRate,
      parts: { value: String(overview?.single_bidder_rate_pct ?? 0).replace(".", lang === "bg" ? "," : "."), unit: "%" },
      caption: lang === "bg" ? "от поръчките с известен брой оферти" : "of contracts with a known bid count",
    },
    overview && overview.kss_audited_projects_count > 0
      ? {
          label: t.kssOverchargeCard,
          parts: moneyParts(overview.total_kss_overcharge_eur, lang),
          prefix: "+",
          caption: lang === "bg" ? `${overview.kss_audited_projects_count} одитирани КСС` : `${overview.kss_audited_projects_count} audited BoQs`,
          color: C.accent,
          onClick: () => {
            setOnlyKss(true);
            setSortBy("overcharge_desc");
          },
        }
      : {
          label: lang === "bg" ? "Период" : "Period",
          parts: { value: "12", unit: lang === "bg" ? "месеца" : "months" },
          caption: meta ? `${(meta.window.ted_notices || 0).toLocaleString("bg-BG")} ${lang === "bg" ? "обявления в TED" : "TED notices"}` : "",
        },
  ];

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
          <div className="flex items-center gap-5">
            <a
              href="#forensics"
              className="hidden sm:inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-2 hover:text-accent transition-colors"
            >
              <span className="w-1.5 h-1.5 inline-block" style={{ background: C.accent }} />
              {lang === "bg" ? "Разследвания" : "Forensics"}
            </a>
            <Segmented value={lang} onChange={setLang} options={[{ id: "bg", label: "БГ" }, { id: "en", label: "EN" }]} />
            <button
              onClick={() => setAboutOpen(true)}
              className="h-8 px-3.5 text-[12px] font-medium border border-ink hover:bg-ink hover:text-paper transition-colors"
            >
              {lang === "bg" ? "За данните" : "About the data"}
            </button>
          </div>
        </div>
      </header>

      {meta?.demo && (
        <div className="bg-warn-soft border-b border-rule text-[12px] text-ink-2">
          <div className="mx-auto max-w-[1440px] px-6 lg:px-10 py-2">
            {lang === "bg"
              ? "Демо режим: част от данните са илюстративни и не отразяват реални поръчки."
              : "Demo mode: some data is illustrative and does not reflect real contracts."}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1440px] px-6 lg:px-10">
        {error && (
          <div className="mt-6 border-l-2 border-accent bg-accent-soft px-4 py-3 text-[13px]">{error}</div>
        )}

        {/* ─────────────── Editorial headline ─────────────── */}
        <section className="grid grid-cols-12 gap-x-10 gap-y-6 pt-14 pb-12 border-b border-rule">
          <div className="col-span-12 lg:col-span-8">
            <div className="eyebrow">
              {t.overview}
              {meta ? ` · ${lang === "bg" ? "обновено" : "updated"} ${formatDate(meta.generated_at, lang)}` : ""}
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
            {kpis.map((k) => (
              <div
                key={k.label}
                onClick={k.onClick}
                className={`bg-paper px-5 py-6 last:col-span-2 md:last:col-span-1 ${
                  k.onClick ? "cursor-pointer group hover:bg-surface transition-colors" : ""
                }`}
              >
                <div className="eyebrow flex items-center gap-1.5">
                  {k.label}
                  {k.onClick && <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>}
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span
                    className="text-[30px] xl:text-[34px] leading-none font-light tracking-[-0.02em] tnum"
                    style={{ color: k.color ?? C.ink }}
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
        <section
          className={`sticky top-14 z-20 bg-paper/95 backdrop-blur flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-3.5 border-b border-rule ${
            interactive ? "" : "opacity-60 pointer-events-none"
          }`}
        >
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
            {(overview?.kss_audited_projects_count ?? 0) > 0 && (
              <button
                onClick={() => setOnlyKss(!onlyKss)}
                className={`h-7 px-3 text-[12px] border transition-colors inline-flex items-center gap-2 ${
                  onlyKss ? "bg-ink text-paper border-ink" : "border-rule-strong text-ink-2 hover:border-ink"
                }`}
              >
                {t.lensKss}
                <span className={`tnum ${onlyKss ? "text-paper/70" : "text-faint"}`}>{overview?.kss_audited_projects_count}</span>
              </button>
            )}
            {selectedOblastName && (
              <button onClick={() => setSelectedOblast(null)} className="h-7 px-3 text-[12px] bg-ink text-paper inline-flex items-center gap-2">
                {selectedOblastName} <span className="text-paper/70">✕</span>
              </button>
            )}
            {flagFilter && (
              <button
                onClick={() => setFlagFilter("")}
                className="h-7 px-3 text-[12px] bg-ink text-paper inline-flex items-center gap-2 max-w-[280px]"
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
            {officialFilter && index?.officials[officialFilter] && (
              <button
                onClick={() => setOfficialFilter(null)}
                className="h-7 px-3 text-[12px] bg-ink text-paper inline-flex items-center gap-2"
              >
                {lang === "bg" ? index.officials[officialFilter].name_bg : index.officials[officialFilter].name_en}{" "}
                <span className="text-paper/70">✕</span>
              </button>
            )}
            {riskFilter && (
              <button onClick={() => setRiskFilter("")} className="h-7 px-3 text-[12px] bg-ink text-paper inline-flex items-center gap-2">
                {riskFilter === "flagged" ? t.flaggedOnly : `${t.colRisk}: ${t[riskFilter as "critical" | "high" | "medium" | "low"]}`}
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
              projects={pins}
              totalSites={totalCount}
              selectedOblast={selectedOblast}
              onSelectOblast={(c) => interactive && setSelectedOblast(c)}
              onSelectProject={(p) => openRow(p, p.kss_overcharge_eur > 0 ? "kss" : "overview")}
              lang={lang}
            />
          </div>

          <aside className="col-span-12 xl:col-span-4 space-y-12">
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
                      onClick={() => interactive && setGovernanceLevel(active ? "" : g.level)}
                      className={`block w-full text-left group ${governanceLevel && !active ? "opacity-45" : ""}`}
                    >
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span className={`${active ? "font-medium" : ""} group-hover:underline underline-offset-4`}>
                          {getGovernanceLabel(g.level, lang, true)}
                        </span>
                        <span className="tnum">{formatMoney(g.total_eur, true)}</span>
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
                          {lang === "bg" ? "под риск" : "at risk"} · {g.flagged_count.toLocaleString("bg-BG")}/{g.count.toLocaleString("bg-BG")}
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

            <div>
              <SectionHead eyebrow={`03 — ${lang === "bg" ? "Сигнали" : "Signals"}`} title={t.topRedFlagsTitle} note={t.topRedFlagsNote} />
              <div className="divide-y divide-rule border-y border-rule">
                {topFlags.map((f) => {
                  const active = flagFilter === f.code;
                  return (
                    <button
                      key={f.code}
                      onClick={() => interactive && setFlagFilter(active ? "" : f.code)}
                      className={`w-full text-left py-2.5 group ${flagFilter && !active ? "opacity-45" : ""}`}
                    >
                      <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                        <span className={`truncate ${active ? "font-medium" : ""} group-hover:text-ink text-ink-2`}>
                          {shortFlag(lang === "bg" ? f.title_bg : f.title_en)}
                        </span>
                        <span className="tnum text-ink shrink-0">{f.count.toLocaleString("bg-BG")}</span>
                      </div>
                      <div className="mt-1.5 h-[3px] bg-sunk">
                        <div className="h-full" style={{ width: `${(f.count / maxFlagCount) * 100}%`, background: severityColor(f.severity) }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </section>

        {/* ─────────────── Leadership timeline (X=Year, Y=Composite, Officials below) ─────────────── */}
        <LeadershipTimeline
          chronology={chronology}
          selectedOblast={selectedOblast}
          selectedOfficialId={officialFilter}
          liveOfficialIds={liveOfficialIds}
          onSelectOfficial={setOfficialFilter}
          lang={lang}
        />

        {/* ─────────────── Authorities ─────────────── */}
        {overview && overview.top_flagged_authorities.length > 0 && (
          <section className="py-12 border-b border-rule">
            <SectionHead eyebrow={`05 — ${lang === "bg" ? "Възложители" : "Authorities"}`} title={t.topAuthoritiesTitle} />
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px] min-w-[720px]">
                <thead>
                  <tr className="border-b border-ink">
                    <th className="eyebrow text-left font-medium py-2 w-8">#</th>
                    <th className="eyebrow text-left font-medium py-2">{t.buyer}</th>
                    <th className="eyebrow text-left font-medium py-2">{lang === "bg" ? "Област" : "Province"}</th>
                    <th className="eyebrow text-left font-medium py-2">{lang === "bg" ? "Ниво" : "Level"}</th>
                    <th className="eyebrow text-right font-medium py-2 pl-6">{lang === "bg" ? "Рискови" : "Flagged"}</th>
                    <th className="eyebrow text-right font-medium py-2 pl-6">{t.colValue}</th>
                    <th className="eyebrow text-left font-medium py-2 pl-8 w-44">{lang === "bg" ? "Макс. индекс" : "Max index"}</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.top_flagged_authorities.slice(0, 8).map((a, i) => (
                    <tr
                      key={a.buyer_name}
                      onClick={() => interactive && setSearchQuery(searchQuery === a.buyer_name ? "" : a.buyer_name)}
                      className="border-b border-rule hover:bg-surface cursor-pointer transition-colors"
                    >
                      <td className="py-3 text-muted tnum">{String(i + 1).padStart(2, "0")}</td>
                      <td className="py-3 pr-4 font-medium">{a.buyer_name}</td>
                      <td className="py-3 pr-4 text-ink-2">{lang === "bg" ? a.oblast_name_bg : a.oblast_name_en}</td>
                      <td className="py-3 text-ink-2">{getGovernanceLabel(a.governance_level, lang)}</td>
                      <td className="py-3 text-right pl-6 tnum">
                        {a.flagged_count}
                        <span className="text-faint">/{a.count}</span>
                      </td>
                      <td className="py-3 text-right pl-6 tnum">{formatMoney(a.total_eur, true)}</td>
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

        {/* ─────────────── Automated Forensic Investigations ─────────────── */}
        <ForensicInvestigations
          forensics={forensics}
          lang={lang}
          onOpenContractId={openContractById}
          onFilterSearch={filterAndScrollToRegister}
        />

        {/* ─────────────── Contract register ─────────────── */}
        <section id="register" className="py-12 scroll-mt-16">
          <SectionHead
            eyebrow={`07 — ${lang === "bg" ? "Регистър" : "Register"}`}
            title={t.explorerTitle}
            note={`${totalCount.toLocaleString("bg-BG")} ${t.projectsWord}`}
          />

          <div className={`flex flex-wrap items-end gap-x-8 gap-y-3 mb-6 ${interactive ? "" : "opacity-60 pointer-events-none"}`}>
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
              {(overview?.kss_audited_projects_count ?? 0) > 0 && <option value="overcharge_desc">{t.sortByOvercharge}</option>}
              <option value="value_desc">{t.sortByValue}</option>
              <option value="date_desc">{t.sortByDate}</option>
            </select>
          </div>

          <div className="hidden lg:grid grid-cols-[72px_minmax(0,1fr)_150px_120px] gap-6 border-b border-ink pb-2">
            <span className="eyebrow">{t.colRisk}</span>
            <span className="eyebrow">{t.colProject}</span>
            <span className="eyebrow text-right">{t.colValue}</span>
            <span className="eyebrow text-right">{lang === "bg" ? "КСС" : "BoQ"}</span>
          </div>

          {filtered.length === 0 ? (
            <div className="py-16 text-center text-[13px] text-muted">
              {all
                ? lang === "bg"
                  ? "Няма поръчки, отговарящи на филтрите."
                  : "No contracts match the current filters."
                : lang === "bg"
                ? "Зареждане…"
                : "Loading…"}
            </div>
          ) : (
            <div className="divide-y divide-rule">
              {filtered.slice(0, visible).map((p) => (
                <article
                  key={p.external_id}
                  onClick={() => openRow(p)}
                  className="grid grid-cols-[56px_minmax(0,1fr)] lg:grid-cols-[72px_minmax(0,1fr)_150px_120px] gap-x-6 gap-y-3 py-5 cursor-pointer group hover:bg-surface transition-colors -mx-3 px-3"
                >
                  <div className="pt-0.5">
                    <div className="text-[24px] leading-none font-light tnum" style={{ color: riskTextColor(p.risk_score) }}>
                      {p.risk_score}
                    </div>
                    <div className="mt-2 w-10">
                      <ScoreBar score={p.risk_score} />
                    </div>
                  </div>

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
                      {p.official_id && index?.officials[p.official_id] && (
                        <>
                          <span className="mx-1.5 text-faint">·</span>
                          <span className="text-muted">
                            {index.officials[p.official_id].role === "pm"
                              ? lang === "bg"
                                ? "Премиер: "
                                : "PM: "
                              : lang === "bg"
                              ? "Кмет: "
                              : "Mayor: "}
                            {lang === "bg"
                              ? index.officials[p.official_id].name_bg
                              : index.officials[p.official_id].name_en}
                          </span>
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

                  <div className="col-start-2 lg:col-start-auto lg:text-right">
                    <div className="text-[15px] tnum">{formatMoney(p.effective_value_eur)}</div>
                    <div className="text-[11.5px] text-muted tnum mt-0.5">
                      {p.bids_count != null && p.bids_count > 0 ? (
                        <span style={{ color: p.bids_count === 1 ? C.accent : undefined }}>
                          {p.bids_count === 1 ? t.singleBid : `${p.bids_count} ${t.bids}`}
                        </span>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </div>
                  </div>

                  <div className="col-start-2 lg:col-start-auto flex lg:justify-end items-start">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openRow(p, "kss");
                      }}
                      className={`h-7 px-2.5 text-[11.5px] border tnum transition-colors ${
                        p.kss_overcharge_eur > 0
                          ? "border-accent text-accent hover:bg-accent hover:text-surface"
                          : p.kss_items_count > 0
                          ? "border-rule-strong text-ok hover:border-ink"
                          : "border-rule-strong text-muted hover:border-ink hover:text-ink"
                      }`}
                    >
                      {p.kss_overcharge_eur > 0
                        ? `+${formatMoney(p.kss_overcharge_eur, true)}`
                        : p.kss_items_count > 0
                        ? lang === "bg"
                          ? "В норма ✓"
                          : "OK ✓"
                        : lang === "bg"
                        ? "Анализ"
                        : "Analyse"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {all && filtered.length > visible && (
            <div className="pt-8 flex items-center justify-center gap-4">
              <button
                onClick={() => setVisible((v) => v + PAGE_SIZE * 2)}
                className="h-9 px-5 text-[12.5px] font-medium border border-ink hover:bg-ink hover:text-paper transition-colors"
              >
                {lang === "bg" ? "Покажи още" : "Show more"}
              </button>
              <span className="text-[12px] text-muted tnum">
                {Math.min(visible, filtered.length).toLocaleString("bg-BG")} / {filtered.length.toLocaleString("bg-BG")}
              </span>
            </div>
          )}
        </section>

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
        key={`${activeRow?.external_id ?? "none"}-${drawerTab}`}
        row={activeRow}
        initialTab={drawerTab}
        onClose={closeDrawer}
        lang={lang}
      />

      <AboutDataModal open={aboutOpen} onClose={() => setAboutOpen(false)} lang={lang} meta={meta} total={initial?.total ?? index?.projects.length ?? 0} />
    </div>
  );
}
