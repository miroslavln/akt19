"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CitizenReport, CurrencyMode, KssSummary, Lang, Project } from "@/lib/types";
import {
  formatMoney,
  formatNumber,
  getCategoryLabel,
  getGovernanceLabel,
  getRiskLabel,
  getVerdictLabel,
  LABELS,
} from "@/lib/i18n";
import { C, riskTextColor, RISK_SCALE, severityColor } from "@/lib/palette";
import { RangePlot, RiskMeter } from "@/components/ui";

type Tab = "overview" | "kss" | "ground_truth";

interface Props {
  project: Project | null;
  initialTab?: Tab;
  onClose: () => void;
  onUpdated: (updated: Project) => void;
  lang: Lang;
  currency: CurrencyMode;
  apiBase: string;
}

const VERDICTS = ["unbuilt_phantom", "poor_quality", "abandoned", "verified_ok"] as const;

/** Removes the redundant wrapper prefix on OCDS identifiers ("OCDS-ocds-…" → "ocds-…"). */
function cleanId(s: string): string {
  return s.replace(/OCDS-(?=ocds-)/gi, "");
}

function verdictMeta(v: string, lang: Lang) {
  const bg = lang === "bg";
  switch (v) {
    case "unbuilt_phantom":
      return { color: RISK_SCALE[4], label: bg ? "Неизпълнено / фантомен обект" : "Unbuilt / phantom works" };
    case "poor_quality":
      return { color: RISK_SCALE[3], label: bg ? "Некачествено изпълнение" : "Defective workmanship" };
    case "abandoned":
      return { color: C.warn, label: bg ? "Изоставен обект" : "Abandoned site" };
    default:
      return { color: C.ok, label: bg ? "Потвърдено изпълнение" : "Verified as built" };
  }
}

function Fact({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`py-3 border-b border-rule ${wide ? "col-span-2" : ""}`}>
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1.5 text-[13px] text-ink leading-snug">{children}</dd>
    </div>
  );
}

function BlockTitle({ n, children, right }: { n: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4 mb-4 pb-2 border-b border-ink">
      <h3 className="text-[13px] font-medium flex items-baseline gap-3">
        <span className="text-faint tnum text-[11px]">{n}</span>
        {children}
      </h3>
      {right}
    </div>
  );
}

export default function ProjectAuditDrawer({
  project,
  initialTab = "overview",
  onClose,
  onUpdated,
  lang,
  currency,
  apiBase,
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);

  const [apiKey, setApiKey] = useState("");
  const [auditing, setAuditing] = useState(false);
  const [auditMsg, setAuditMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [kss, setKss] = useState<KssSummary | null>(null);
  const [kssLoading, setKssLoading] = useState(true);
  const [kssUploading, setKssUploading] = useState(false);
  const [kssMsg, setKssMsg] = useState<string | null>(null);

  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [verdict, setVerdict] = useState<string>("unbuilt_phantom");
  const [authorName, setAuthorName] = useState("");
  const [note, setNote] = useState("");
  const [gpsLat, setGpsLat] = useState(project?.latitude != null ? String(project.latitude) : "");
  const [gpsLon, setGpsLon] = useState(project?.longitude != null ? String(project.longitude) : "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const refreshProject = useCallback(
    async (id: number) => {
      const r = await fetch(`${apiBase}/api/projects/${id}`);
      if (r.ok) onUpdated(await r.json());
    },
    [apiBase, onUpdated]
  );

  const loadEvidence = useCallback(
    async (id: number) => {
      try {
        const [k, r] = await Promise.all([
          fetch(`${apiBase}/api/projects/${id}/kss`),
          fetch(`${apiBase}/api/projects/${id}/reports`),
        ]);
        if (k.ok) setKss(await k.json());
        if (r.ok) setReports(await r.json());
      } finally {
        setKssLoading(false);
        setReportsLoading(false);
      }
    },
    [apiBase]
  );

  const projectId = project?.id;
  useEffect(() => {
    if (projectId != null) loadEvidence(projectId);
  }, [projectId, loadEvidence]);

  if (!project) return null;

  const t = LABELS[lang];
  const bg = lang === "bg";
  const m = project.extracted_metrics || { has_quantified_scope: false };
  const lat = project.latitude ?? 42.6977;
  const lon = project.longitude ?? 23.3219;
  const money = (n: number | null | undefined, compact = false) => formatMoney(n, currency, compact);
  const altMoney = (n: number | null | undefined) => formatMoney(n, currency === "EUR" ? "BGN" : "EUR");

  async function runAudit() {
    if (!project) return;
    setAuditing(true);
    setAuditMsg(null);
    try {
      const r = await fetch(`${apiBase}/api/projects/${project.id}/audit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: apiKey.trim() || null }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || "Audit failed");
      const updated: Project = await r.json();
      onUpdated(updated);
      setAuditMsg(bg ? `Анализът е обновен · ${updated.ai_provider}` : `Analysis refreshed · ${updated.ai_provider}`);
    } catch (e: unknown) {
      setAuditMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setAuditing(false);
    }
  }

  async function uploadKss(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !project) return;
    setKssUploading(true);
    setKssMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await fetch(`${apiBase}/api/projects/${project.id}/kss/upload`, { method: "POST", body: form });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || "Parse failed");
      setKss(data);
      await refreshProject(project.id);
      setKssMsg(
        bg
          ? `${data.items_count} позиции анализирани · ${data.flagged_items_count} над пазарния таван`
          : `${data.items_count} items analysed · ${data.flagged_items_count} above market ceiling`
      );
    } catch (err: unknown) {
      setKssMsg(err instanceof Error ? err.message : "Upload error");
    } finally {
      setKssUploading(false);
      e.target.value = "";
    }
  }

  function fillMyGps() {
    navigator.geolocation?.getCurrentPosition((pos) => {
      setGpsLat(pos.coords.latitude.toFixed(5));
      setGpsLon(pos.coords.longitude.toFixed(5));
    });
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!project || note.trim().length < 5) return;
    setSubmitting(true);
    setReportMsg(null);
    try {
      const form = new FormData();
      form.append("verdict", verdict);
      form.append("note", note.trim());
      if (authorName.trim()) form.append("author_name", authorName.trim());
      if (gpsLat.trim()) form.append("gps_lat", gpsLat.trim());
      if (gpsLon.trim()) form.append("gps_lon", gpsLon.trim());
      if (photo) form.append("photo", photo);
      const r = await fetch(`${apiBase}/api/projects/${project.id}/reports`, { method: "POST", body: form });
      const created = await r.json();
      if (!r.ok) throw new Error(created.detail || "Submission failed");
      setReports((prev) => [created, ...prev]);
      setNote("");
      setPhoto(null);
      await refreshProject(project.id);
      setReportMsg(bg ? "Сигналът е публикуван и включен в индекса на риска." : "Report published and added to the risk index.");
    } catch (err: unknown) {
      setReportMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function upvote(id: number) {
    const r = await fetch(`${apiBase}/api/reports/${id}/upvote`, { method: "POST" });
    if (r.ok) {
      const u: CitizenReport = await r.json();
      setReports((prev) => prev.map((x) => (x.id === id ? u : x)));
    }
  }

  function zdoiLetter(): string {
    if (!project) return "";
    const extra: string[] = [];
    if (kss && kss.total_overcharge_eur > 0) {
      extra.push(
        `При сравнителен анализ на единичните цени в КСС спрямо пазарните референтни стойности е установено потенциално отклонение от €${kss.total_overcharge_eur.toLocaleString("bg-BG")} по ${kss.flagged_items_count} позиции.`
      );
    }
    if (project.citizen_alerts_count > 0) {
      extra.push(
        `Постъпили са ${project.citizen_alerts_count} граждански сигнала от проверка на място (GPS ${project.latitude}, ${project.longitude}) за несъответствия в изпълнението.`
      );
    }
    const qs = (project.zdoi_questions || []).map((q, i) => `${i + 1}. ${cleanId(q.bg)}`).join("\n");
    return `ДО
РЪКОВОДИТЕЛЯ НА
${project.buyer_name}

ЗАЯВЛЕНИЕ ЗА ДОСТЪП ДО ОБЩЕСТВЕНА ИНФОРМАЦИЯ
(по реда на Закона за достъп до обществена информация)

Относно: Обществена поръчка „${project.title_bg}“ (№ ${cleanId(project.external_id)}${
      project.eop_url ? `, ЦАИС ЕОП: ${project.eop_url}` : ""
    }) на стойност €${project.effective_value_eur.toLocaleString("bg-BG")} (${project.effective_value_bgn.toLocaleString("bg-BG")} лв.)

${extra.length ? extra.join("\n") + "\n\n" : ""}На основание чл. 4 и чл. 24 от ЗДОИ моля да ми бъде предоставена по електронен път следната информация:

${qs}

Дата: ${new Date().toISOString().slice(0, 10)}
С уважение,
[Име и фамилия]`;
  }

  async function copyZdoi() {
    await navigator.clipboard.writeText(zdoiLetter());
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  const tabs: { id: Tab; label: string; count?: number; alert?: boolean }[] = [
    { id: "overview", label: bg ? "Анализ" : "Analysis", count: project.flags.length },
    {
      id: "kss",
      label: bg ? "Цени по КСС" : "BoQ prices",
      count: project.kss_items_count || undefined,
      alert: project.kss_overcharge_eur > 0,
    },
    {
      id: "ground_truth",
      label: bg ? "Проверка на място" : "Site check",
      count: project.citizen_reports_count || undefined,
      alert: project.citizen_alerts_count > 0,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/25 fade-in" onClick={onClose}>
      <div
        className="drawer-in w-full max-w-[780px] h-full bg-surface border-l border-rule overflow-y-auto thin-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ─────────── Header ─────────── */}
        <header className="sticky top-0 z-10 bg-surface border-b border-rule px-8 pt-6">
          <div className="flex items-start justify-between gap-6">
            <div className="eyebrow flex flex-wrap gap-x-2 gap-y-1">
              <span className="tnum normal-case tracking-normal">{cleanId(project.external_id)}</span>
              <span className="text-faint">/</span>
              <span>{getGovernanceLabel(project.governance_level, lang, true)}</span>
              <span className="text-faint">/</span>
              <span>{bg ? project.oblast_name_bg : project.oblast_name_en}</span>
              <span className="text-faint">/</span>
              <span>{getCategoryLabel(project.work_category, lang)}</span>
            </div>
            <button onClick={onClose} className="text-[12px] text-muted hover:text-ink shrink-0">
              {bg ? "Затвори" : "Close"} ✕
            </button>
          </div>

          <h2 className="mt-3 text-[21px] leading-[1.25] font-medium tracking-[-0.015em] text-ink">
            {lang === "en" && project.title_en ? project.title_en : project.title_bg}
          </h2>

          <div className="mt-5 grid grid-cols-2 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] items-end gap-x-8 gap-y-4">
            <div>
              <div className="eyebrow">{bg ? "Индекс на риска" : "Risk index"}</div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-[40px] leading-none font-light tnum" style={{ color: riskTextColor(project.risk_score) }}>
                  {project.risk_score}
                </span>
                <span className="text-[13px] text-muted">/100</span>
              </div>
            </div>
            <div className="pb-1.5">
              <RiskMeter score={project.risk_score} width={150} />
              <div className="flex justify-between text-[10px] text-faint mt-1.5 tnum" style={{ width: 150 }}>
                <span>0</span>
                <span>40</span>
                <span>65</span>
                <span>100</span>
              </div>
            </div>
            <div className="pb-1 min-w-0">
              <div className="eyebrow">{bg ? "Оценка" : "Assessment"}</div>
              <div className="mt-1.5 text-[13px] font-medium leading-snug">
                {getRiskLabel(project.risk_level, lang)} · {getVerdictLabel(project.sanity_verdict, lang)}
              </div>
            </div>
            <div className="pb-1 sm:text-right">
              <div className="eyebrow">{t.colValue}</div>
              <div className="mt-1.5 text-[17px] tnum whitespace-nowrap">{money(project.effective_value_eur)}</div>
            </div>
          </div>

          <nav className="mt-6 flex gap-7 -mb-px">
            {tabs.map((x) => (
              <button
                key={x.id}
                onClick={() => setTab(x.id)}
                className={`pb-3 text-[13px] border-b-[1.5px] transition-colors inline-flex items-center gap-2 ${
                  tab === x.id ? "border-ink text-ink font-medium" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {x.label}
                {x.count != null && (
                  <span className="tnum text-[11px]" style={{ color: x.alert ? C.accent : C.faint }}>
                    {x.count}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </header>

        <div className="px-8 py-8 space-y-12">
          {/* ═══════════ ANALYSIS ═══════════ */}
          {tab === "overview" && (
            <>
              <section>
                <BlockTitle n="01">{bg ? "Основни данни" : "Key facts"}</BlockTitle>
                <dl className="grid grid-cols-2 gap-x-8">
                  <Fact label={t.buyer}>
                    {project.buyer_name}
                    {project.municipality && <div className="text-muted text-[12px] mt-0.5">{project.municipality}</div>}
                  </Fact>
                  <Fact label={t.winner}>
                    {project.winner_name || <span className="text-muted">{t.pendingWinner}</span>}
                    {(project.winner_city || project.winner_uic) && (
                      <div className="text-muted text-[12px] mt-0.5 tnum">
                        {project.winner_city}
                        {project.winner_uic ? ` · ЕИК ${project.winner_uic}` : ""}
                      </div>
                    )}
                  </Fact>
                  <Fact label={bg ? "Договорена стойност" : "Contract value"}>
                    <span className="tnum">{money(project.effective_value_eur)}</span>
                    <span className="text-muted text-[12px] tnum ml-2">{altMoney(project.effective_value_eur)}</span>
                  </Fact>
                  <Fact label={bg ? "Прогнозна стойност" : "Estimated value"}>
                    <span className="tnum">{project.estimated_value_eur ? money(project.estimated_value_eur) : "—"}</span>
                    {m.price_to_estimate_pct != null && (
                      <span
                        className="text-[12px] tnum ml-2"
                        style={{ color: m.price_to_estimate_pct >= 98.5 ? C.accent : C.muted }}
                      >
                        {formatNumber(m.price_to_estimate_pct, lang, 1)}% {bg ? "от прогнозата" : "of estimate"}
                      </span>
                    )}
                  </Fact>
                  <Fact label={bg ? "Конкуренция" : "Competition"}>
                    {project.bids_count != null ? (
                      <span className="tnum" style={{ color: project.bids_count === 1 ? C.accent : undefined }}>
                        {project.bids_count === 1 ? t.singleBid : `${project.bids_count} ${t.bids}`}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Fact>
                  <Fact label={bg ? "Процедура" : "Procedure"}>
                    <span className="font-mono text-[12px] uppercase">{project.procedure_type}</span>
                    {project.cpv_code && <span className="text-muted text-[12px] ml-2 tnum">CPV {project.cpv_code}</span>}
                  </Fact>
                  <Fact label={bg ? "Публикувано" : "Published"}>
                    <span className="tnum">{project.publication_date || "—"}</span>
                  </Fact>
                  <Fact label={bg ? "Местоположение" : "Location"}>
                    <span className="font-mono text-[12px]">
                      {lat.toFixed(4)}, {lon.toFixed(4)}
                    </span>
                  </Fact>
                </dl>
              </section>

              <section>
                <BlockTitle n="02">{t.doesItMakeSense}</BlockTitle>
                {m.unit_cost_eur && m.quantity && m.benchmark_min_eur != null && m.benchmark_max_eur != null ? (
                  <div className="grid grid-cols-12 gap-6 items-end">
                    <div className="col-span-12 sm:col-span-4">
                      <div className="eyebrow">{bg ? "Единична цена" : "Unit cost"}</div>
                      <div className="mt-1.5 flex items-baseline gap-1.5">
                        <span
                          className="text-[28px] leading-none font-light tnum"
                          style={{ color: (m.ratio_to_benchmark_max || 0) > 1.2 ? C.accent : C.ok }}
                        >
                          {money(m.unit_cost_eur, true)}
                        </span>
                        <span className="text-[12px] text-muted">/ {bg ? m.unit_label_bg : m.unit_label_en}</span>
                      </div>
                      <div className="text-[12px] text-muted mt-2 tnum">
                        {formatNumber(m.quantity, lang, 1)} {bg ? m.unit_label_bg : m.unit_label_en}{" "}
                        {bg ? "обем" : "scope"}
                        {m.ratio_to_benchmark_max ? ` · ${formatNumber(m.ratio_to_benchmark_max, lang, 1)}× ${bg ? "от тавана" : "of ceiling"}` : ""}
                      </div>
                    </div>
                    <div className="col-span-12 sm:col-span-8">
                      <RangePlot
                        min={m.benchmark_min_eur}
                        max={m.benchmark_max_eur}
                        value={m.unit_cost_eur}
                        height={26}
                        showTicks
                        format={(n) => money(n, true)}
                      />
                      <div className="text-[11.5px] text-muted mt-1">
                        {bg ? "Референтен диапазон: " : "Reference range: "}
                        {bg ? m.benchmark_label_bg : m.benchmark_label_en}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] text-ink-2 leading-relaxed max-w-[62ch]">
                    {bg
                      ? "Публичното описание не съдържа обща дължина или площ, по която да се изчисли единична цена. Отворете „Цени по КСС“ за поредов анализ на материалите."
                      : "The public description gives no total length or area to derive a unit cost. Open “BoQ prices” for a line-by-line material analysis."}
                  </p>
                )}
              </section>

              <section>
                <BlockTitle
                  n="03"
                  right={<span className="text-[11px] text-faint font-mono">{project.ai_provider}</span>}
                >
                  {bg ? "Заключение" : "Assessment summary"}
                </BlockTitle>
                <p className="text-[14.5px] leading-[1.65] text-ink border-l-2 border-ink pl-5 max-w-[66ch]">
                  {bg ? project.ai_summary_bg : project.ai_summary_en}
                </p>
                <div className="mt-5 flex flex-wrap items-end gap-4">
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={bg ? "Gemini / OpenAI ключ (по избор) за задълбочен анализ" : "Gemini / OpenAI key (optional) for deep analysis"}
                    className="field flex-1 min-w-[240px]"
                  />
                  <button
                    onClick={runAudit}
                    disabled={auditing}
                    className="h-8 px-3.5 text-[12px] font-medium border border-ink hover:bg-ink hover:text-paper disabled:opacity-40 transition-colors"
                  >
                    {auditing ? "…" : bg ? "Обнови анализа" : "Refresh analysis"}
                  </button>
                </div>
                {auditMsg && <p className="text-[12px] text-muted mt-2">{auditMsg}</p>}
              </section>

              <section>
                <BlockTitle n="04" right={<span className="text-[11px] text-muted tnum">{project.flags.length}</span>}>
                  {bg ? "Сигнали за риск" : "Risk signals"}
                </BlockTitle>
                {project.flags.length === 0 ? (
                  <p className="text-[13px] text-muted">
                    {bg ? "Не са открити сигнали по зададените индикатори." : "No signals triggered across the indicators."}
                  </p>
                ) : (
                  <ol className="divide-y divide-rule">
                    {project.flags.map((f, i) => (
                      <li key={`${f.code}-${i}`} className="py-4 grid grid-cols-[14px_minmax(0,1fr)_48px] gap-x-3">
                        <span className="w-2 h-2 mt-1.5" style={{ background: severityColor(f.severity) }} />
                        <div>
                          <div className="text-[13.5px] font-medium leading-snug">{bg ? f.title_bg : f.title_en}</div>
                          <p className="text-[12.5px] text-ink-2 leading-relaxed mt-1">{bg ? f.detail_bg : f.detail_en}</p>
                        </div>
                        <span className="text-right font-mono text-[11.5px] text-muted pt-0.5">+{f.points}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section>
                <BlockTitle
                  n="05"
                  right={
                    <button onClick={copyZdoi} className="text-[12px] underline underline-offset-4 hover:text-accent">
                      {copied ? (bg ? "Копирано ✓" : "Copied ✓") : bg ? "Копирай заявлението" : "Copy request letter"}
                    </button>
                  }
                >
                  {bg ? "Заявление по ЗДОИ" : "Freedom of information request (ЗДОИ)"}
                </BlockTitle>
                <ol className="space-y-2.5">
                  {(project.zdoi_questions || []).map((q, i) => (
                    <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)] text-[13px] leading-relaxed text-ink-2">
                      <span className="tnum text-faint">{i + 1}.</span>
                      <span>{cleanId(bg ? q.bg : q.en)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}

          {/* ═══════════ BoQ / КСС ═══════════ */}
          {tab === "kss" && (
            <>
              <section>
                <p className="text-[13px] text-ink-2 leading-relaxed max-w-[64ch]">
                  {bg
                    ? "Количествено-стойностната сметка (КСС) показва цената на всяка позиция. Сравняваме договорените единични цени с пазарни диапазони за България; всичко над 1,2× тавана се отчита като надценка."
                    : "The Bill of Quantities (КСС) prices every line item. Contract unit prices are compared with Bulgarian market ranges; anything above 1.2× the ceiling counts as overcharge."}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <label className="h-8 px-3.5 text-[12px] font-medium bg-ink text-paper hover:bg-ink-2 cursor-pointer inline-flex items-center transition-colors">
                    {kssUploading ? (bg ? "Обработка…" : "Processing…") : bg ? "Качи КСС (.xlsx, .pdf, .csv)" : "Upload BoQ (.xlsx, .pdf, .csv)"}
                    <input type="file" accept=".csv,.xlsx,.pdf,.json" onChange={uploadKss} className="hidden" />
                  </label>
                  <a
                    href={`${apiBase}/api/kss/template.csv`}
                    download
                    className="h-8 px-3.5 text-[12px] border border-rule-strong hover:border-ink inline-flex items-center transition-colors"
                  >
                    {bg ? "Шаблон .csv" : "Template .csv"}
                  </a>
                  {kssMsg && <span className="text-[12px] text-muted">{kssMsg}</span>}
                </div>
              </section>

              {kssLoading ? (
                <div className="text-[13px] text-muted">{bg ? "Зареждане…" : "Loading…"}</div>
              ) : kss && kss.items.length > 0 ? (
                <>
                  <section className="grid grid-cols-3 border-y border-rule">
                    {[
                      { l: bg ? "Стойност по КСС" : "BoQ total", v: money(kss.total_kss_eur, true), c: C.ink },
                      { l: bg ? "Надценка" : "Overcharge", v: `+${money(kss.total_overcharge_eur, true)}`, c: C.accent },
                      {
                        l: bg ? "Позиции над тавана" : "Items over ceiling",
                        v: `${kss.flagged_items_count}/${kss.items_count}`,
                        c: C.ink,
                        s: `${formatNumber(kss.overcharge_pct, lang, 1)}% ${bg ? "от сумата" : "of total"}`,
                      },
                    ].map((x, i) => (
                      <div key={x.l} className={`py-5 ${i > 0 ? "pl-6 border-l border-rule" : ""}`}>
                        <div className="eyebrow">{x.l}</div>
                        <div className="mt-2 text-[26px] leading-none font-light tnum" style={{ color: x.c }}>
                          {x.v}
                        </div>
                        {x.s && <div className="text-[11.5px] text-muted mt-1.5 tnum">{x.s}</div>}
                      </div>
                    ))}
                  </section>

                  <section>
                    <BlockTitle
                      n="01"
                      right={
                        <span className="flex items-center gap-4 text-[11px] text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-4 h-2 inline-block" style={{ background: "#d9d4c7" }} />
                            {bg ? "пазарен диапазон" : "market range"}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full inline-block" style={{ background: C.accent }} />
                            {bg ? "договорена цена" : "contract price"}
                          </span>
                        </span>
                      }
                    >
                      {bg ? "Позиции" : "Line items"}
                    </BlockTitle>
                    <ol className="divide-y divide-rule">
                      {kss.items.map((it) => {
                        const flagged = it.status === "extreme_overprice" || it.status === "overpriced";
                        return (
                          <li key={it.id} className="py-4">
                            <div className="flex items-start justify-between gap-6">
                              <div className="min-w-0 grid grid-cols-[28px_minmax(0,1fr)]">
                                <span className="tnum text-[11px] text-faint pt-0.5">{String(it.line_no).padStart(2, "0")}</span>
                                <div>
                                  <div className="text-[13px] font-medium leading-snug">
                                    {lang === "en" && it.item_name_en ? it.item_name_en : it.item_name_bg}
                                  </div>
                                  <div className="text-[11.5px] text-muted mt-1 tnum">
                                    {formatNumber(it.quantity, lang)} {it.unit} × {money(it.unit_price_eur)}
                                    {it.market_min_eur != null && it.market_max_eur != null && (
                                      <>
                                        <span className="mx-2 text-faint">·</span>
                                        {bg ? "пазар" : "market"} {money(it.market_min_eur)}–{money(it.market_max_eur)}
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-[13px] tnum" style={{ color: flagged ? C.accent : C.muted }}>
                                  {it.estimated_overcharge_eur > 0 ? `+${money(it.estimated_overcharge_eur, true)}` : "—"}
                                </div>
                                {it.ratio_to_market_max != null && (
                                  <div className="text-[11px] tnum mt-0.5" style={{ color: flagged ? C.accent : C.ok }}>
                                    {formatNumber(it.ratio_to_market_max, lang, 2)}×
                                  </div>
                                )}
                              </div>
                            </div>
                            {it.market_min_eur != null && it.market_max_eur != null && (
                              <div className="mt-3 pl-7 pr-20">
                                <RangePlot min={it.market_min_eur} max={it.market_max_eur} value={it.unit_price_eur} height={16} />
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                </>
              ) : (
                <div className="border border-dashed border-rule-strong py-14 px-8 text-center">
                  <div className="text-[14px] font-medium">{bg ? "Няма качена КСС" : "No BoQ uploaded yet"}</div>
                  <p className="text-[12.5px] text-muted mt-2 max-w-[48ch] mx-auto leading-relaxed">
                    {bg
                      ? "Изтеглете КСС от преписката в ЦАИС ЕОП и я качете тук. Поддържат се Excel, PDF и CSV."
                      : "Download the BoQ from the CAIS EOP dossier and upload it here. Excel, PDF and CSV are supported."}
                  </p>
                </div>
              )}
            </>
          )}

          {/* ═══════════ SITE CHECK ═══════════ */}
          {tab === "ground_truth" && (
            <>
              <section className="grid grid-cols-12 gap-6 items-end border-b border-rule pb-8">
                <div className="col-span-12 sm:col-span-6">
                  <div className="eyebrow">{bg ? "Координати на обекта" : "Site coordinates"}</div>
                  <div className="mt-2 font-mono text-[20px] tracking-tight">
                    {lat.toFixed(5)}, {lon.toFixed(5)}
                  </div>
                  <div className="text-[12px] text-muted mt-1">
                    {project.governance_level === "national"
                      ? bg
                        ? `Област ${project.oblast_name_bg}`
                        : `${project.oblast_name_en} province`
                      : project.municipality || project.oblast_name_bg}
                  </div>
                </div>
                <div className="col-span-12 sm:col-span-6 flex flex-wrap sm:justify-end gap-2">
                  {[
                    { href: `https://www.google.com/maps/@${lat},${lon},18z/data=!3m1!1e3`, l: bg ? "Сателит" : "Satellite" },
                    { href: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`, l: "Street View" },
                    { href: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`, l: "OpenStreetMap" },
                  ].map((x) => (
                    <a
                      key={x.l}
                      href={x.href}
                      target="_blank"
                      rel="noreferrer"
                      className="h-8 px-3 text-[12px] border border-rule-strong hover:border-ink inline-flex items-center gap-1.5 transition-colors"
                    >
                      {x.l} <span className="text-faint">↗</span>
                    </a>
                  ))}
                </div>
              </section>

              <section>
                <BlockTitle n="01">{bg ? "Подай сигнал от обекта" : "Report from the site"}</BlockTitle>
                <form onSubmit={submitReport} className="space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-rule border border-rule">
                    {VERDICTS.map((v) => {
                      const meta = verdictMeta(v, lang);
                      const on = verdict === v;
                      return (
                        <button
                          type="button"
                          key={v}
                          onClick={() => setVerdict(v)}
                          className={`text-left p-3 text-[12px] leading-snug transition-colors ${
                            on ? "bg-ink text-paper" : "bg-surface hover:bg-paper text-ink-2"
                          }`}
                        >
                          <span className="block w-2 h-2 mb-2" style={{ background: meta.color }} />
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>

                  <textarea
                    rows={3}
                    required
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      bg
                        ? "Какво виждате на място? Напр. липсваща настилка, напукан асфалт, незавършени бордюри…"
                        : "What do you see on site? E.g. missing surface, cracked asphalt, unfinished curbs…"
                    }
                    className="box-field leading-relaxed resize-none"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3">
                    <input
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder={bg ? "Име или организация (по избор)" : "Name or organisation (optional)"}
                      className="field"
                    />
                    <input value={gpsLat} onChange={(e) => setGpsLat(e.target.value)} placeholder="Lat" className="field font-mono" />
                    <input value={gpsLon} onChange={(e) => setGpsLon(e.target.value)} placeholder="Lon" className="field font-mono" />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-4 text-[12px]">
                      <label className="cursor-pointer underline underline-offset-4 hover:text-accent">
                        {photo ? photo.name : bg ? "Прикачи снимка" : "Attach photo"}
                        <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] || null)} className="hidden" />
                      </label>
                      <button type="button" onClick={fillMyGps} className="text-muted hover:text-ink">
                        {bg ? "Използвай моя GPS" : "Use my GPS"}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="h-9 px-5 text-[12.5px] font-medium bg-ink text-paper hover:bg-ink-2 disabled:opacity-40 transition-colors"
                    >
                      {submitting ? "…" : bg ? "Публикувай" : "Publish"}
                    </button>
                  </div>
                  {reportMsg && <p className="text-[12px] text-muted">{reportMsg}</p>}
                </form>
              </section>

              <section>
                <BlockTitle n="02" right={<span className="text-[11px] text-muted tnum">{reports.length}</span>}>
                  {bg ? "Сигнали от граждани" : "Citizen reports"}
                </BlockTitle>
                {reportsLoading ? (
                  <div className="text-[13px] text-muted">{bg ? "Зареждане…" : "Loading…"}</div>
                ) : reports.length === 0 ? (
                  <p className="text-[13px] text-muted">
                    {bg ? "Все още няма сигнали за този обект." : "No reports for this site yet."}
                  </p>
                ) : (
                  <div className="space-y-10">
                    {reports.map((r) => {
                      const meta = verdictMeta(r.verdict, lang);
                      const src = r.photo_url ? (r.photo_url.startsWith("http") ? r.photo_url : `${apiBase}${r.photo_url}`) : null;
                      return (
                        <article key={r.id}>
                          <div className="flex flex-wrap items-baseline justify-between gap-3">
                            <span className="inline-flex items-center gap-2 text-[12.5px] font-medium" style={{ color: meta.color }}>
                              <span className="w-2 h-2 inline-block" style={{ background: meta.color }} />
                              {meta.label}
                            </span>
                            <span className="text-[11.5px] text-muted tnum">
                              {r.author_name} · {r.created_at}
                            </span>
                          </div>
                          <p className="text-[13.5px] leading-relaxed text-ink mt-2.5 max-w-[66ch]">{r.note}</p>
                          {src && (
                            <figure className="mt-4 border border-rule bg-paper">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={src} alt={meta.label} className="w-full max-h-72 object-cover block" />
                              <figcaption className="px-3 py-2 text-[10.5px] text-muted font-mono border-t border-rule">
                                {r.gps_lat?.toFixed(5) ?? "—"}, {r.gps_lon?.toFixed(5) ?? "—"}
                              </figcaption>
                            </figure>
                          )}
                          <div className="mt-3 flex justify-end">
                            <button
                              onClick={() => upvote(r.id)}
                              className="text-[12px] text-muted hover:text-ink inline-flex items-center gap-2"
                            >
                              {bg ? "Потвърждавам" : "I confirm this"}
                              <span className="tnum border border-rule-strong px-1.5 py-0.5 text-ink">{r.upvotes}</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* Footer links */}
          <footer className="pt-6 border-t border-rule flex flex-wrap gap-6 text-[12px]">
            {project.eop_url && (
              <a href={project.eop_url} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-accent">
                {bg ? "Преписка в ЦАИС ЕОП" : "CAIS EOP dossier"} ↗
              </a>
            )}
            {project.ted_url && (
              <a href={project.ted_url} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-accent">
                {bg ? "Обявление в TED" : "TED notice"} ↗
              </a>
            )}
          </footer>
        </div>
      </div>
    </div>
  );
}
