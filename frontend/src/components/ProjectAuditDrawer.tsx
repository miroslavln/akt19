"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CitizenReport,
  CurrencyMode,
  KssSummary,
  Lang,
  Project,
} from "@/lib/types";
import {
  formatMoney,
  getCategoryLabel,
  getGovernanceLabel,
  getVerdictLabel,
  LABELS,
} from "@/lib/i18n";

interface Props {
  project: Project | null;
  initialTab?: "overview" | "kss" | "ground_truth";
  onClose: () => void;
  onUpdated: (updated: Project) => void;
  lang: Lang;
  currency: CurrencyMode;
  apiBase: string;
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
  const [activeTab, setActiveTab] = useState<"overview" | "kss" | "ground_truth">(initialTab);

  // Overview state
  const [apiKey, setApiKey] = useState("");
  const [auditing, setAuditing] = useState(false);
  const [copiedZdoi, setCopiedZdoi] = useState(false);
  const [auditMsg, setAuditMsg] = useState<string | null>(null);

  // KSS (Bill of Quantities) state
  const [kssData, setKssData] = useState<KssSummary | null>(null);
  const [kssLoading, setKssLoading] = useState(false);
  const [kssUploading, setKssUploading] = useState(false);
  const [kssMsg, setKssMsg] = useState<string | null>(null);

  // Citizen Ground-Truth state
  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [verdict, setVerdict] = useState<string>("unbuilt_phantom");
  const [authorName, setAuthorName] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [gpsLat, setGpsLat] = useState<string>("");
  const [gpsLon, setGpsLon] = useState<string>("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, project?.id]);

  const refreshParentProject = useCallback(async (projId: number) => {
    const res = await fetch(`${apiBase}/api/projects/${projId}`);
    if (res.ok) {
      const fresh: Project = await res.json();
      onUpdated(fresh);
    }
  }, [apiBase, onUpdated]);

  const fetchKssAndReports = useCallback(async (projId: number, lat?: number | null, lon?: number | null) => {
    setKssLoading(true);
    setReportsLoading(true);
    if (lat != null) setGpsLat(String(lat));
    if (lon != null) setGpsLon(String(lon));
    try {
      const [kRes, rRes] = await Promise.all([
        fetch(`${apiBase}/api/projects/${projId}/kss`),
        fetch(`${apiBase}/api/projects/${projId}/reports`),
      ]);
      if (kRes.ok) setKssData(await kRes.json());
      if (rRes.ok) setReports(await rRes.json());
    } finally {
      setKssLoading(false);
      setReportsLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    if (project) {
      setKssMsg(null);
      setReportMsg(null);
      setAuditMsg(null);
      fetchKssAndReports(project.id, project.latitude, project.longitude);
    }
  }, [project?.id, fetchKssAndReports]);

  if (!project) return null;
  const t = LABELS[lang];
  const m = project.extracted_metrics || { has_quantified_scope: false };

  const riskBadgeColor =
    project.risk_level === "critical"
      ? "bg-red-500/20 text-red-300 border-red-500/50"
      : project.risk_level === "high"
      ? "bg-orange-500/20 text-orange-300 border-orange-500/50"
      : project.risk_level === "medium"
      ? "bg-amber-500/20 text-amber-300 border-amber-500/50"
      : "bg-emerald-500/20 text-emerald-300 border-emerald-500/50";

  async function handleRunAudit() {
    if (!project) return;
    setAuditing(true);
    setAuditMsg(null);
    try {
      const resp = await fetch(`${apiBase}/api/projects/${project.id}/audit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: apiKey.trim() || null }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || "Audit request failed");
      }
      const updated: Project = await resp.json();
      onUpdated(updated);
      setAuditMsg(
        lang === "bg"
          ? `Одитът е обновен успешно (${updated.ai_provider})`
          : `Audit refreshed via ${updated.ai_provider}`
      );
    } catch (e: unknown) {
      setAuditMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setAuditing(false);
    }
  }

  async function handleKssUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !project) return;
    setKssUploading(true);
    setKssMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const resp = await fetch(`${apiBase}/api/projects/${project.id}/kss/upload`, {
        method: "POST",
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || "KSS parse failed");
      setKssData(data);
      await refreshParentProject(project.id);
      setKssMsg(
        lang === "bg"
          ? `Успешно анализирани ${data.items_count} позиции от КСС (${data.flagged_items_count} със завишена цена)!`
          : `Parsed & benchmarked ${data.items_count} BoQ items (${data.flagged_items_count} overpriced)!`
      );
    } catch (err: unknown) {
      setKssMsg(err instanceof Error ? err.message : "Upload error");
    } finally {
      setKssUploading(false);
    }
  }

  function handleUseBrowserGps() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setGpsLat(pos.coords.latitude.toFixed(5));
      setGpsLon(pos.coords.longitude.toFixed(5));
    });
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!project || note.trim().length < 5) return;
    setSubmittingReport(true);
    setReportMsg(null);
    try {
      const form = new FormData();
      form.append("verdict", verdict);
      form.append("note", note.trim());
      if (authorName.trim()) form.append("author_name", authorName.trim());
      if (gpsLat.trim()) form.append("gps_lat", gpsLat.trim());
      if (gpsLon.trim()) form.append("gps_lon", gpsLon.trim());
      if (photoFile) form.append("photo", photoFile);

      const resp = await fetch(`${apiBase}/api/projects/${project.id}/reports`, {
        method: "POST",
        body: form,
      });
      const created = await resp.json();
      if (!resp.ok) throw new Error(created.detail || "Report submission failed");

      setReports((prev) => [created, ...prev]);
      setNote("");
      setPhotoFile(null);
      await refreshParentProject(project.id);
      setReportMsg(
        lang === "bg"
          ? "✓ Вашият сигнал и GPS проверка са записани и добавени към риск досието!"
          : "✓ Field report & photo verification saved and added to project risk score!"
      );
    } catch (err: unknown) {
      setReportMsg(err instanceof Error ? err.message : "Failed to submit");
    } finally {
      setSubmittingReport(false);
    }
  }

  async function handleUpvote(repId: number) {
    const res = await fetch(`${apiBase}/api/reports/${repId}/upvote`, { method: "POST" });
    if (res.ok) {
      const updatedRep: CitizenReport = await res.json();
      setReports((prev) => prev.map((r) => (r.id === repId ? updatedRep : r)));
    }
  }

  function buildZdoiLetter(): string {
    if (!project) return "";
    const extraLines: string[] = [];
    if (kssData && kssData.total_overcharge_eur > 0) {
      extraLines.push(
        `При сравнителен анализ на единичните цени в КСС спрямо пазарните референтни стойности е установено потенциално отклонение (надценка) от €${kssData.total_overcharge_eur.toLocaleString("bg-BG")} по ${kssData.flagged_items_count} позиции.`
      );
    }
    if (project.citizen_alerts_count > 0) {
      extraLines.push(
        `Постъпили са ${project.citizen_alerts_count} бр. граждански сигнали от проверка на място (GPS ${project.latitude}, ${project.longitude}) за несъответствия в реалното изпълнение.`
      );
    }
    const qs = (project.zdoi_questions || [])
      .map((q, idx) => `${idx + 1}. ${q.bg}`)
      .join("\n");

    return `ДО
РЪКОВОДИТЕЛЯ / КМЕТА НА
${project.buyer_name}

ЗАЯВЛЕНИЕ ЗА ДОСТЪП ДО ОБЩЕСТВЕНА ИНФОРМАЦИЯ
(по реда на Закона за достъп до обществена информация - ЗДОИ)

Относно: Обществена поръчка „${project.title_bg}“ (Реф. № ${project.external_id}${
      project.eop_url ? ` / ЦАИС ЕОП: ${project.eop_url}` : ""
    }) на стойност €${project.effective_value_eur.toLocaleString("bg-BG")} (${project.effective_value_bgn.toLocaleString("bg-BG")} лв.)

Уважаеми г-н/г-жо Ръководител,

${extraLines.length ? extraLines.join("\n") + "\n\n" : ""}На основание чл. 4 и чл. 24 от ЗДОИ, моля да ми бъде предоставена по електронен път следната обществена информация:

${qs}

Дата: ${new Date().toISOString().slice(0, 10)}
С уважение,
[Три имена / Граждански одитор]`;
  }

  async function handleCopyZdoi() {
    await navigator.clipboard.writeText(buildZdoiLetter());
    setCopiedZdoi(true);
    setTimeout(() => setCopiedZdoi(false), 2500);
  }

  const lat = project.latitude ?? 42.6977;
  const lon = project.longitude ?? 23.3219;
  const googleSatUrl = `https://www.google.com/maps/@${lat},${lon},18z/data=!3m1!1e3`;
  const googleStreetUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-3xl bg-slate-900 border-l border-slate-700 h-full overflow-y-auto p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${riskBadgeColor}`}>
                {lang === "bg" ? "Риск" : "Risk"}: {project.risk_score}/100
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                {getGovernanceLabel(project.governance_level, lang)}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                {lang === "bg" ? project.oblast_name_bg : project.oblast_name_en}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30">
                {getCategoryLabel(project.work_category, lang)}
              </span>
            </div>
            <h2 className="text-lg font-bold text-white leading-snug">
              {lang === "en" && project.title_en ? project.title_en : project.title_bg}
            </h2>
            <p className="text-xs text-slate-400">
              ID: {project.external_id} · {project.publication_date || "—"} · GPS {lat.toFixed(4)}, {lon.toFixed(4)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white text-sm font-bold"
          >
            ✕
          </button>
        </div>

        {/* 3 Investigation Tabs */}
        <div className="grid grid-cols-3 gap-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800 text-xs font-semibold">
          <button
            onClick={() => setActiveTab("overview")}
            className={`py-2 px-2 rounded-lg transition ${
              activeTab === "overview"
                ? "bg-slate-800 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            🔍 {lang === "bg" ? "Общ Одит & ЗДОИ" : "Forensic Audit"}
          </button>
          <button
            onClick={() => setActiveTab("kss")}
            className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 ${
              activeTab === "kss"
                ? "bg-rose-600 text-white shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <span>📋 {lang === "bg" ? "КСС Цени" : "BoQ (КСС) Audit"}</span>
            {project.kss_items_count > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-black/30 text-[10px]">
                {project.kss_items_count}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("ground_truth")}
            className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 ${
              activeTab === "ground_truth"
                ? "bg-amber-600 text-white shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <span>📸 {lang === "bg" ? "Проверка на място" : "Site Photos & GPS"}</span>
            {project.citizen_reports_count > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-black/30 text-[10px]">
                {project.citizen_reports_count}
              </span>
            )}
          </button>
        </div>

        {/* ============================
            TAB 1: FORENSIC OVERVIEW
           ============================ */}
        {activeTab === "overview" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-sm">
              <div>
                <div className="text-xs text-slate-400">{t.buyer}</div>
                <div className="font-semibold text-white mt-0.5">{project.buyer_name}</div>
                {project.municipality && (
                  <div className="text-xs text-slate-400 mt-0.5">{project.municipality}</div>
                )}
              </div>
              <div>
                <div className="text-xs text-slate-400">{t.winner}</div>
                <div className="font-semibold text-amber-300 mt-0.5">
                  {project.winner_name || t.pendingWinner}
                </div>
                {(project.winner_city || project.winner_uic) && (
                  <div className="text-xs text-slate-400 mt-0.5">
                    {project.winner_city} {project.winner_uic ? `· ЕИК ${project.winner_uic}` : ""}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/80">
                <div className="text-xs text-slate-400">
                  {lang === "bg" ? "Стойност на договора" : "Contract Value"}
                </div>
                <div className="text-base font-bold text-emerald-400 mt-0.5">
                  {formatMoney(project.effective_value_eur, currency)}
                </div>
                <div className="text-xs text-slate-400">
                  {formatMoney(project.effective_value_eur, currency === "EUR" ? "BGN" : "EUR")}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/80">
                <div className="text-xs text-slate-400">
                  {lang === "bg" ? "Конкуренция / Процедура" : "Competition / Procedure"}
                </div>
                <div className="font-semibold text-white mt-0.5">
                  {project.bids_count != null
                    ? `${project.bids_count} ${project.bids_count === 1 ? t.singleBid : t.bids}`
                    : lang === "bg"
                    ? "Няма данни за оферти"
                    : "Bid count pending"}{" "}
                  · <span className="text-slate-300 uppercase text-xs">{project.procedure_type}</span>
                </div>
                {m.price_to_estimate_pct != null && (
                  <div
                    className={`text-xs font-medium mt-0.5 ${
                      m.price_to_estimate_pct >= 98.5 ? "text-rose-400" : "text-emerald-400"
                    }`}
                  >
                    {m.price_to_estimate_pct}% {lang === "bg" ? "от прогнозната цена" : "of estimated ceiling"}
                  </div>
                )}
              </div>
            </div>

            {/* Unit-Cost Engineering Sanity Box */}
            <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">{t.doesItMakeSense}</h3>
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                    project.sanity_verdict === "suspicious_pricing"
                      ? "bg-red-500/20 text-red-300"
                      : project.sanity_verdict === "opaque_scope"
                      ? "bg-amber-500/20 text-amber-300"
                      : project.sanity_verdict === "low_competition"
                      ? "bg-orange-500/20 text-orange-300"
                      : "bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  {getVerdictLabel(project.sanity_verdict, lang)}
                </span>
              </div>

              {m.unit_cost_eur && m.quantity ? (
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap justify-between gap-2 text-slate-300">
                    <span>
                      {lang === "bg" ? "Извлечен обем:" : "Extracted scope:"}{" "}
                      <strong className="text-white">
                        {m.quantity} {lang === "bg" ? m.unit_label_bg : m.unit_label_en}
                      </strong>
                    </span>
                    <span>
                      {lang === "bg" ? "Единична цена:" : "Implied unit cost:"}{" "}
                      <strong
                        className={
                          (m.ratio_to_benchmark_max || 0) > 1.25
                            ? "text-rose-400 text-sm"
                            : "text-emerald-400 text-sm"
                        }
                      >
                        {formatMoney(m.unit_cost_eur, currency)} /{" "}
                        {lang === "bg" ? m.unit_label_bg : m.unit_label_en}
                      </strong>
                    </span>
                  </div>
                  <div className="text-slate-400">
                    {lang === "bg" ? "Референтна норма:" : "BG Benchmark:"}{" "}
                    <span className="text-slate-200">
                      {lang === "bg" ? m.benchmark_label_bg : m.benchmark_label_en}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  {lang === "bg"
                    ? "В публичното резюме липсват общи км/кв.м — отворете таба „📋 КСС Цени“ за поредов одит на материалите и единичните цени."
                    : "Summary text omits macro km/m² — open the '📋 BoQ (КСС) Audit' tab above for line-by-line construction material price checks."}
                </p>
              )}
            </div>

            {/* AI Sanity Summary */}
            <div className="bg-indigo-950/30 border border-indigo-500/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-indigo-200">
                  {lang === "bg" ? "AI Одиторско Заключение" : "AI Sanity & Forensic Summary"}
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                  {project.ai_provider}
                </span>
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">
                {lang === "bg" ? project.ai_summary_bg : project.ai_summary_en}
              </p>
              <div className="pt-2 border-t border-indigo-500/20 flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    lang === "bg"
                      ? "По избор: Gemini / OpenAI API ключ за жив LLM одит"
                      : "Optional: Gemini / OpenAI API key for live LLM audit"
                  }
                  className="flex-1 min-w-[210px] bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handleRunAudit}
                  disabled={auditing}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold transition"
                >
                  {auditing ? "..." : lang === "bg" ? "Стартирай AI Одит" : "Run Deep AI Audit"}
                </button>
              </div>
              {auditMsg && <p className="text-xs text-indigo-300">{auditMsg}</p>}
            </div>

            {/* Triggered Red Flags */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-white">
                {lang === "bg"
                  ? `Открити червени флази (${project.flags.length})`
                  : `Triggered Fraud, BoQ & Field Red Flags (${project.flags.length})`}
              </h3>
              {project.flags.map((fl, idx) => (
                <div
                  key={`${fl.code}-${idx}`}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-rose-300">
                      {lang === "bg" ? fl.title_bg : fl.title_en}
                    </span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-rose-500/15 text-rose-300">
                      +{fl.points} pts
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {lang === "bg" ? fl.detail_bg : fl.detail_en}
                  </p>
                </div>
              ))}
            </div>

            {/* ЗДОИ Generator */}
            <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-amber-300">
                  {lang === "bg"
                    ? "Генератор на заявление по ЗДОИ"
                    : "Bulgarian FOIA (ЗДОИ) Audit Request Generator"}
                </h3>
                <button
                  onClick={handleCopyZdoi}
                  className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-xs font-semibold transition"
                >
                  {copiedZdoi
                    ? lang === "bg"
                      ? "✓ Копирано!"
                      : "✓ Copied!"
                    : lang === "bg"
                    ? "Копирай ЗДОИ Заявление"
                    : "Copy BG FOIA Letter"}
                </button>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300">
                {(project.zdoi_questions || []).map((q, i) => (
                  <li key={i}>{lang === "bg" ? q.bg : q.en}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* ==============================================
            TAB 2: KSS (BILL OF QUANTITIES) PRICE AUDITOR
           ============================================== */}
        {activeTab === "kss" && (
          <div className="space-y-4">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {lang === "bg"
                      ? "Поредов одит на Количествено-стойностна сметка (КСС)"
                      : "Bill of Quantities (КСС) Line-Item Market Price Audit"}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {lang === "bg"
                      ? "Сравнява единичните цени на асфалт, бетон, бордюри, тръби, пейки и дограма с пазарните тавани в България"
                      : "Benchmarks unit prices of asphalt, curbs, pipes, benches, concrete & insulation against Bulgarian market ceilings"}
                  </p>
                </div>
                <a
                  href={`${apiBase}/api/kss/template.csv`}
                  download
                  className="text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  ⬇ {lang === "bg" ? "Примерен КСС (.csv)" : "Sample КСС (.csv)"}
                </a>
              </div>

              {/* Upload custom Excel / PDF / CSV KSS */}
              <label className="block w-full text-center py-2.5 px-4 rounded-xl border border-dashed border-rose-500/50 hover:border-rose-400 bg-rose-950/15 text-xs font-semibold text-rose-200 cursor-pointer transition">
                {kssUploading
                  ? lang === "bg"
                    ? "Анализиране на КСС файла..."
                    : "Parsing & benchmarking BoQ file..."
                  : lang === "bg"
                  ? "📤 Качи КСС файл от ЦАИС ЕОП (.xlsx Excel, .pdf, .csv) за автоматичен ценови одит"
                  : "📤 Upload BoQ (КСС) File from CAIS EOP (.xlsx Excel, .pdf, .csv) to Audit Line Prices"}
                <input
                  type="file"
                  accept=".csv,.xlsx,.pdf,.json"
                  onChange={handleKssUpload}
                  className="hidden"
                />
              </label>
              {kssMsg && <div className="text-xs text-emerald-300">{kssMsg}</div>}
            </div>

            {kssLoading ? (
              <div className="text-xs text-slate-400 py-8 text-center">Loading КСС...</div>
            ) : kssData && kssData.items.length > 0 ? (
              <>
                {/* KSS Overcharge Rollup Banner */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                    <div className="text-[11px] text-slate-400">
                      {lang === "bg" ? "Одитирана сума по КСС" : "Audited BoQ Total"}
                    </div>
                    <div className="text-base font-bold text-white mt-0.5">
                      {formatMoney(kssData.total_kss_eur, currency)}
                    </div>
                  </div>
                  <div className="bg-slate-950 border border-rose-500/40 rounded-xl p-3">
                    <div className="text-[11px] text-rose-300">
                      {lang === "bg" ? "Засечена надценка" : "Estimated Overcharge"}
                    </div>
                    <div className="text-base font-extrabold text-rose-400 mt-0.5">
                      +{formatMoney(kssData.total_overcharge_eur, currency)}
                    </div>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                    <div className="text-[11px] text-slate-400">
                      {lang === "bg" ? "Завишени позиции" : "Inflated Items"}
                    </div>
                    <div className="text-base font-bold text-amber-300 mt-0.5">
                      {kssData.flagged_items_count} / {kssData.items_count} ({kssData.overcharge_pct}%)
                    </div>
                  </div>
                </div>

                {/* KSS Line Items Table */}
                <div className="space-y-2.5">
                  {kssData.items.map((item) => {
                    const isExtreme = item.status === "extreme_overprice";
                    const isOver = item.status === "overpriced";
                    const cardBorder = isExtreme
                      ? "border-red-500/60 bg-red-950/20"
                      : isOver
                      ? "border-orange-500/50 bg-orange-950/15"
                      : "border-slate-800 bg-slate-950";

                    return (
                      <div key={item.id} className={`border rounded-xl p-3.5 space-y-2 ${cardBorder}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="text-xs font-semibold text-white">
                            #{item.line_no}.{" "}
                            {lang === "en" && item.item_name_en
                              ? item.item_name_en
                              : item.item_name_bg}
                          </div>
                          {item.ratio_to_market_max != null && (
                            <span
                              className={`shrink-0 text-[11px] font-bold px-2 py-0.5 rounded ${
                                isExtreme
                                  ? "bg-red-600 text-white"
                                  : isOver
                                  ? "bg-orange-600 text-white"
                                  : "bg-emerald-600/30 text-emerald-300"
                              }`}
                            >
                              {item.ratio_to_market_max > 1.2
                                ? `${item.ratio_to_market_max}x ${lang === "bg" ? "над тавана" : "over norm"}`
                                : lang === "bg"
                                ? "✓ Пазарна цена"
                                : "✓ Market norm"}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1 border-t border-slate-800/70">
                          <div>
                            <span className="text-slate-400 block text-[10px]">
                              {lang === "bg" ? "Количество" : "Quantity"}
                            </span>
                            <strong className="text-slate-200">
                              {item.quantity.toLocaleString("bg-BG")} {item.unit}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">
                              {lang === "bg" ? "Договорена ед. цена" : "Contract Unit Price"}
                            </span>
                            <strong className={isExtreme || isOver ? "text-rose-300" : "text-emerald-300"}>
                              {formatMoney(item.unit_price_eur, currency)} / {item.unit}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">
                              {lang === "bg" ? "Пазарен таван" : "BG Market Ceiling"}
                            </span>
                            <span className="text-slate-200">
                              {item.market_max_eur
                                ? `≤ ${formatMoney(item.market_max_eur, currency)} / ${item.unit}`
                                : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">
                              {lang === "bg" ? "Надценка" : "Excess Spend"}
                            </span>
                            <strong className={item.estimated_overcharge_eur > 0 ? "text-rose-400" : "text-slate-400"}>
                              {item.estimated_overcharge_eur > 0
                                ? `+${formatMoney(item.estimated_overcharge_eur, currency)}`
                                : "0"}
                            </strong>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
                {lang === "bg"
                  ? "Все още няма качена КСС за този проект. Свалете КСС таблицата от преписката в ЦАИС ЕОП (или пробвайте примерния .csv шаблон горе) и я качете тук за моментален одит!"
                  : "No BoQ (КСС) uploaded for this contract yet. Download the BoQ from the CAIS EOP dossier (or use the sample .csv template above) and upload it here for instant line-item auditing!"}
              </div>
            )}
          </div>
        )}

        {/* ====================================================
            TAB 3: CITIZEN GROUND-TRUTH, SATELLITE & SITE PHOTOS
           ==================================================== */}
        {activeTab === "ground_truth" && (
          <div className="space-y-5">
            {/* GPS & Satellite / Street View Verification Strip */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {lang === "bg"
                      ? "Сателитна и теренна проверка („Реално ли е построено?“)"
                      : "Satellite & Street-Level Ground Truth ('Was it actually built?')"}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    📍 GPS: {lat.toFixed(5)}, {lon.toFixed(5)} (
                    {project.governance_level === "national"
                      ? lang === "bg"
                        ? `Област ${project.oblast_name_bg}`
                        : `${project.oblast_name_en} Province`
                      : project.municipality || project.oblast_name_bg}
                    )
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={googleSatUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition"
                >
                  🛰️ {lang === "bg" ? "Google Сателит" : "Google Satellite"}
                </a>
                <a
                  href={googleStreetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
                >
                  🛣️ {lang === "bg" ? "Google Street View" : "Google Street View"}
                </a>
                <a
                  href={osmUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
                >
                  🗺️ OpenStreetMap
                </a>
              </div>
            </div>

            {/* Submit New Citizen Field Report + Photo */}
            <form
              onSubmit={handleSubmitReport}
              className="bg-slate-950 border border-amber-500/30 rounded-xl p-4 space-y-3"
            >
              <h3 className="text-sm font-bold text-amber-300">
                {lang === "bg"
                  ? "📸 Подай граждански сигнал / снимка от обекта"
                  : "📸 Submit On-Site Citizen Verification & Photo"}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <select
                  value={verdict}
                  onChange={(e) => setVerdict(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="unbuilt_phantom">
                    🚨 {lang === "bg" ? "Неизпълнено / Фантомен ремонт" : "Unbuilt / Phantom Works"}
                  </option>
                  <option value="poor_quality">
                    ⚠️ {lang === "bg" ? "Некачествено / Вече се руши" : "Defective / Already Crumbling"}
                  </option>
                  <option value="abandoned">
                    🚧 {lang === "bg" ? "Изоставен обект без техника" : "Abandoned Site / No Crew"}
                  </option>
                  <option value="verified_ok">
                    ✅ {lang === "bg" ? "Реално изпълнено и качествено" : "Verified Built & Good Quality"}
                  </option>
                </select>

                <input
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder={lang === "bg" ? "Вашето име / организация (по избор)" : "Your name / group (optional)"}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder:text-slate-500"
                />
              </div>

              <textarea
                rows={2}
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  lang === "bg"
                    ? "Опишете какво виждате на място (напр. липсващ асфалт, пропаднали бордюри, реална дебелина на настилката)..."
                    : "Describe what is actually on site (e.g. unpaved street, cracked asphalt after 2 months, missing curbs)..."
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer font-medium">
                    📷 {photoFile ? photoFile.name : lang === "bg" ? "Прикачи снимка" : "Attach Site Photo"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleUseBrowserGps}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                  >
                    📍 {lang === "bg" ? "Моят GPS" : "My GPS"}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submittingReport}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold transition"
                >
                  {submittingReport
                    ? "..."
                    : lang === "bg"
                    ? "Публикувай сигнал"
                    : "Publish Field Report"}
                </button>
              </div>
              {reportMsg && <div className="text-xs text-emerald-300">{reportMsg}</div>}
            </form>

            {/* Existing Citizen Field Reports & Evidence Photos */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                {lang === "bg"
                  ? `Доклади и снимки от граждани (${reports.length})`
                  : `Geotagged Citizen Reports & Photos (${reports.length})`}
              </h4>
              {reportsLoading ? (
                <div className="text-xs text-slate-400">Loading...</div>
              ) : reports.length === 0 ? (
                <div className="text-xs text-slate-400 bg-slate-950 border border-slate-800 rounded-xl p-4">
                  {lang === "bg"
                    ? "Все още няма качени снимки от граждани за този обект. Бъдете първият наблюдател на място!"
                    : "No citizen photos uploaded for this project yet. Be the first local observer to verify it!"}
                </div>
              ) : (
                reports.map((rep) => {
                  const vBadge =
                    rep.verdict === "unbuilt_phantom"
                      ? {
                          cls: "bg-red-500/20 text-red-300 border-red-500/40",
                          lbl: lang === "bg" ? "🚨 Неизпълнен / Фантомен обект" : "🚨 Unbuilt / Phantom Works",
                        }
                      : rep.verdict === "poor_quality"
                      ? {
                          cls: "bg-orange-500/20 text-orange-300 border-orange-500/40",
                          lbl: lang === "bg" ? "⚠️ Некачествено / Руши се" : "⚠️ Crumbling / Poor Quality",
                        }
                      : rep.verdict === "abandoned"
                      ? {
                          cls: "bg-amber-500/20 text-amber-300 border-amber-500/40",
                          lbl: lang === "bg" ? "🚧 Изоставен обект" : "🚧 Abandoned Site",
                        }
                      : {
                          cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
                          lbl: lang === "bg" ? "✅ Реално изпълнено" : "✅ Verified Completed",
                        };

                  const fullPhotoUrl = rep.photo_url
                    ? rep.photo_url.startsWith("http")
                      ? rep.photo_url
                      : `${apiBase}${rep.photo_url}`
                    : null;

                  return (
                    <div
                      key={rep.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className={`px-2.5 py-0.5 rounded-md border font-semibold ${vBadge.cls}`}>
                          {vBadge.lbl}
                        </span>
                        <span className="text-slate-400">
                          {rep.author_name} · {rep.created_at}
                        </span>
                      </div>

                      <p className="text-xs text-slate-200 leading-relaxed">{rep.note}</p>

                      {fullPhotoUrl && (
                        <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={fullPhotoUrl}
                            alt="Citizen site verification"
                            className="w-full max-h-64 object-cover"
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                        <span className="font-mono">
                          GPS: {rep.gps_lat?.toFixed(4) ?? "—"}, {rep.gps_lon?.toFixed(4) ?? "—"}
                        </span>
                        <button
                          onClick={() => handleUpvote(rep.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold transition"
                        >
                          👍 {lang === "bg" ? "Потвърждавам" : "Confirm"} ({rep.upvotes})
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Official Footer Links */}
        <div className="flex flex-wrap gap-2.5 pt-3 border-t border-slate-800">
          {project.eop_url && (
            <a
              href={project.eop_url}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
            >
              ↗ {lang === "bg" ? "Преписка в ЦАИС ЕОП (eop.bg)" : "Official CAIS EOP Dossier"}
            </a>
          )}
          {project.ted_url && (
            <a
              href={project.ted_url}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
            >
              ↗ {lang === "bg" ? "Обявление (TED)" : "EU TED Notice"}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
