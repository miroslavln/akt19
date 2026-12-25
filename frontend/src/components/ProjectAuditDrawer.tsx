"use client";

import React, { useEffect, useState } from "react";
import { KssSummary, Lang, ProjectDetail, ProjectRow } from "@/lib/types";
import {
  formatMoney,
  formatNumber,
  getCategoryLabel,
  getGovernanceLabel,
  getRiskLabel,
  getVerdictLabel,
  LABELS,
} from "@/lib/i18n";
import { loadCatalog, loadDetail } from "@/lib/data";
import { auditKss, kssTemplateCsv, parseKssFile } from "@/lib/kssAudit";
import { C, riskTextColor, severityColor } from "@/lib/palette";
import { RangePlot, RiskMeter } from "@/components/ui";

type Tab = "overview" | "kss";

interface Props {
  row: ProjectRow | null;
  initialTab?: Tab;
  onClose: () => void;
  lang: Lang;
}

/** Removes the redundant wrapper prefix on OCDS identifiers ("OCDS-ocds-…" → "ocds-…"). */
function cleanId(s: string): string {
  return s.replace(/OCDS-(?=ocds-)/gi, "");
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-3 border-b border-rule">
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

export default function ProjectAuditDrawer({ row, initialTab = "overview", onClose, lang }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [localKss, setLocalKss] = useState<KssSummary | null>(null);
  const [localName, setLocalName] = useState<string | null>(null);
  const [kssBusy, setKssBusy] = useState(false);
  const [kssMsg, setKssMsg] = useState<string | null>(null);

  const file = row?.file;
  useEffect(() => {
    if (!file) return;
    let alive = true;
    loadDetail(file)
      .then((d) => alive && setDetail(d))
      .catch((e: unknown) => alive && setLoadError(e instanceof Error ? e.message : "Error"));
    return () => {
      alive = false;
    };
  }, [file]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!row) return null;

  const t = LABELS[lang];
  const bg = lang === "bg";
  const project = detail?.project ?? null;
  const m = project?.extracted_metrics || { has_quantified_scope: false };
  const lat = row.latitude ?? 42.6977;
  const lon = row.longitude ?? 23.3219;
  const money = (n: number | null | undefined, compact = false) => formatMoney(n, compact);
  const kss = localKss ?? detail?.kss ?? null;

  async function onKssFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setKssBusy(true);
    setKssMsg(null);
    try {
      const [{ rows, currency: cur }, catalog] = await Promise.all([parseKssFile(f), loadCatalog()]);
      if (!rows.length) throw new Error(bg ? "Не са открити позиции (наименование, мярка, количество, ед. цена)." : "No line items found (name, unit, quantity, unit price).");
      const res = auditKss(rows, cur, catalog);
      setLocalKss(res);
      setLocalName(f.name);
      setKssMsg(
        bg
          ? `${res.items_count} позиции · ${res.flagged_items_count} над пазарния таван`
          : `${res.items_count} items · ${res.flagged_items_count} above market ceiling`
      );
    } catch (err: unknown) {
      setKssMsg(err instanceof Error ? err.message : "Error");
    } finally {
      setKssBusy(false);
    }
  }

  function downloadTemplate() {
    const blob = new Blob([kssTemplateCsv()], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "kss_template_bg.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function zdoiLetter(): string {
    if (!project) return "";
    const extra =
      kss && kss.total_overcharge_eur > 0
        ? `При сравнителен анализ на единичните цени в КСС спрямо пазарните референтни стойности е установено потенциално отклонение от €${kss.total_overcharge_eur.toLocaleString("bg-BG")} по ${kss.flagged_items_count} позиции.\n\n`
        : "";
    const qs = (project.zdoi_questions || []).map((q, i) => `${i + 1}. ${cleanId(q.bg)}`).join("\n");
    return `ДО
РЪКОВОДИТЕЛЯ НА
${project.buyer_name}

ЗАЯВЛЕНИЕ ЗА ДОСТЪП ДО ОБЩЕСТВЕНА ИНФОРМАЦИЯ
(по реда на Закона за достъп до обществена информация)

Относно: Обществена поръчка „${project.title_bg}“ (№ ${cleanId(project.external_id)}${
      project.eop_url ? `, ЦАИС ЕОП: ${project.eop_url}` : ""
    }) на стойност €${project.effective_value_eur.toLocaleString("bg-BG")}

${extra}На основание чл. 4 и чл. 24 от ЗДОИ моля да ми бъде предоставена по електронен път следната информация:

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
    { id: "overview", label: bg ? "Анализ" : "Analysis", count: row.flags.length },
    {
      id: "kss",
      label: bg ? "Цени по КСС" : "BoQ prices",
      count: row.kss_items_count || undefined,
      alert: row.kss_overcharge_eur > 0,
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
              <span className="tnum normal-case tracking-normal">{cleanId(row.external_id)}</span>
              <span className="text-faint">/</span>
              <span>{getGovernanceLabel(row.governance_level, lang, true)}</span>
              <span className="text-faint">/</span>
              <span>{bg ? row.oblast_name_bg : row.oblast_name_en}</span>
              <span className="text-faint">/</span>
              <span>{getCategoryLabel(row.work_category, lang)}</span>
            </div>
            <button onClick={onClose} className="text-[12px] text-muted hover:text-ink shrink-0">
              {bg ? "Затвори" : "Close"} ✕
            </button>
          </div>

          <h2 className="mt-3 text-[21px] leading-[1.25] font-medium tracking-[-0.015em] text-ink">
            {lang === "en" && row.title_en ? row.title_en : row.title_bg}
          </h2>

          <div className="mt-5 grid grid-cols-2 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] items-end gap-x-8 gap-y-4">
            <div>
              <div className="eyebrow">{bg ? "Индекс на риска" : "Risk index"}</div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-[40px] leading-none font-light tnum" style={{ color: riskTextColor(row.risk_score) }}>
                  {row.risk_score}
                </span>
                <span className="text-[13px] text-muted">/100</span>
              </div>
            </div>
            <div className="pb-1.5">
              <RiskMeter score={row.risk_score} width={150} />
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
                {getRiskLabel(row.risk_level, lang)} · {getVerdictLabel(row.sanity_verdict, lang)}
              </div>
            </div>
            <div className="pb-1 sm:text-right">
              <div className="eyebrow">{t.colValue}</div>
              <div className="mt-1.5 text-[17px] tnum whitespace-nowrap">{money(row.effective_value_eur)}</div>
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
          {loadError && <p className="text-[13px] text-accent">{loadError}</p>}
          {!project && !loadError && <p className="text-[13px] text-muted">{bg ? "Зареждане…" : "Loading…"}</p>}

          {/* ═══════════ ANALYSIS ═══════════ */}
          {project && tab === "overview" && (
            <>
              <section>
                <BlockTitle n="01">{bg ? "Основни данни" : "Key facts"}</BlockTitle>
                <dl className="grid grid-cols-2 gap-x-8">
                  <Fact label={t.buyer}>
                    {project.buyer_name}
                    {project.municipality && <div className="text-muted text-[12px] mt-0.5">{project.municipality}</div>}
                  </Fact>
                  <Fact label={t.winner}>
                    <div>{project.winner_name || <span className="text-muted">{t.pendingWinner}</span>}</div>
                    {(project.winner_city || project.winner_uic) && (
                      <div className="text-muted text-[12px] mt-0.5 tnum flex flex-wrap items-center gap-x-2">
                        {project.winner_city && <span>{project.winner_city}</span>}
                        {project.winner_uic && (
                          <a
                            href={`https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=${encodeURIComponent(project.winner_uic)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-[11.5px] underline underline-offset-4 hover:text-accent"
                          >
                            ЕИК {project.winner_uic} ↗
                          </a>
                        )}
                      </div>
                    )}
                    {project.contractor_meta && (project.contractor_meta.founded_year || project.contractor_meta.capital_eur != null) && (
                      <div className="mt-1 text-[11.5px] text-muted tnum">
                        {project.contractor_meta.founded_year && (
                          <span>{bg ? `Вписана ${project.contractor_meta.founded_year} г.` : `Est. ${project.contractor_meta.founded_year}`}</span>
                        )}
                        {project.contractor_meta.capital_eur != null && (
                          <span>
                            {project.contractor_meta.founded_year ? " · " : ""}
                            {bg ? "Капитал " : "Capital "}
                            {money(project.contractor_meta.capital_eur)}
                          </span>
                        )}
                        {project.contractor_meta.vat_valid === true && <span className="text-ok"> · ДДС ✓</span>}
                        {project.contractor_meta.vat_valid === false && <span className="text-accent"> · ДДС ✕</span>}
                      </div>
                    )}
                    {project.contractor_meta &&
                      ((project.contractor_meta.owners && project.contractor_meta.owners.length > 0) ||
                        (project.contractor_meta.managers && project.contractor_meta.managers.length > 0)) && (
                        <div className="mt-1 text-[11.5px] text-ink-2">
                          <span className="text-muted">{bg ? "ТР управление: " : "Registry: "}</span>
                          {(project.contractor_meta.owners?.length
                            ? project.contractor_meta.owners
                            : project.contractor_meta.managers || []
                          )
                            .slice(0, 2)
                            .join(" · ")}
                        </div>
                      )}
                  </Fact>
                  {project.consortium_members && (project.is_consortium || project.consortium_members.length > 1) && (
                    <div className="col-span-2 py-3 border-b border-rule">
                      <dt className="eyebrow">
                        {bg
                          ? "Състав на обединението / участници (разкриване по ЕИК)"
                          : "Unmasked consortium / participating entities (by UIC)"}
                      </dt>
                      <dd className="mt-2 divide-y divide-rule border-t border-rule">
                        {project.consortium_members.map((cm, idx) => (
                          <div key={`${cm.uic || cm.name}-${idx}`} className="py-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[12.5px]">
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <span className="font-mono text-[10.5px] text-muted uppercase">
                                {cm.is_dzzd ? (bg ? "[ДЗЗД]" : "[JV]") : bg ? "[Дружество]" : "[Firm]"}
                              </span>
                              <span className={cm.is_dzzd ? "text-muted" : "font-medium text-ink"}>{cm.name}</span>
                              {cm.uic && (
                                <a
                                  href={`https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=${encodeURIComponent(cm.uic)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono text-[11px] text-muted hover:text-accent underline underline-offset-4"
                                >
                                  ЕИК {cm.uic} ↗
                                </a>
                              )}
                            </div>
                            <div className="text-[11.5px] text-muted tnum flex flex-wrap gap-x-3">
                              {cm.founded_year && <span>{bg ? `от ${cm.founded_year} г.` : `est. ${cm.founded_year}`}</span>}
                              {cm.capital_eur != null && (
                                <span>
                                  {bg ? "кап." : "cap."} {money(cm.capital_eur)}
                                </span>
                              )}
                              {cm.size && <span className="uppercase font-mono text-[10.5px]">{cm.size}</span>}
                            </div>
                          </div>
                        ))}
                      </dd>
                    </div>
                  )}
                  <Fact label={bg ? "Договорена стойност" : "Contract value"}>
                    <span className="tnum">{money(project.effective_value_eur)}</span>
                  </Fact>
                  <Fact label={bg ? "Прогнозна стойност" : "Estimated value"}>
                    <span className="tnum">{project.estimated_value_eur ? money(project.estimated_value_eur) : "—"}</span>
                    {m.price_to_estimate_pct != null && (
                      <span className="text-[12px] tnum ml-2" style={{ color: m.price_to_estimate_pct >= 98.5 ? C.accent : C.muted }}>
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
                  <Fact label={project.official?.role === "pm" ? (bg ? "Премиер на поста" : "Prime Minister in office") : (bg ? "Кмет на поста" : "Mayor in office")}>
                    {project.official ? (
                      <>
                        <span className="font-medium">{bg ? project.official.name_bg : project.official.name_en}</span>
                        <div className="text-muted text-[12px] mt-0.5 tnum">
                          {bg ? project.official.party_bg : project.official.party_en}
                          {project.official.role === "mayor" && (
                            <> · {bg ? project.official.city_bg : project.official.city_en}</>
                          )}
                          {" · "}
                          {project.official.start.slice(0, 7)} – {project.official.end ? project.official.end.slice(0, 7) : bg ? "днес" : "present"}
                        </div>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Fact>
                  <Fact label={bg ? "Местоположение (приблизително)" : "Location (approximate)"}>
                    <span className="font-mono text-[12px]">
                      {lat.toFixed(4)}, {lon.toFixed(4)}
                    </span>
                    <div className="mt-1 flex gap-3 text-[12px]">
                      <a
                        href={`https://www.google.com/maps/@${lat},${lon},17z/data=!3m1!1e3`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-4 hover:text-accent"
                      >
                        {bg ? "Сателит" : "Satellite"} ↗
                      </a>
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-4 hover:text-accent"
                      >
                        OSM ↗
                      </a>
                    </div>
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
                        {formatNumber(m.quantity, lang, 1)} {bg ? m.unit_label_bg : m.unit_label_en} {bg ? "обем" : "scope"}
                        {m.ratio_to_benchmark_max
                          ? ` · ${formatNumber(m.ratio_to_benchmark_max, lang, 1)}× ${bg ? "от тавана" : "of ceiling"}`
                          : ""}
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
                      ? "Публичното описание не съдържа обща дължина или площ, по която да се изчисли единична цена. Отворете „Цени по КСС“ за поредов анализ."
                      : "The public description gives no total length or area to derive a unit cost. Open “BoQ prices” for a line-by-line analysis."}
                  </p>
                )}
              </section>

              <section>
                <BlockTitle n="03" right={<span className="text-[11px] text-faint font-mono">{project.ai_provider}</span>}>
                  {bg ? "Заключение" : "Assessment summary"}
                </BlockTitle>
                <p className="text-[14.5px] leading-[1.65] text-ink border-l-2 border-ink pl-5 max-w-[66ch]">
                  {bg ? project.ai_summary_bg : project.ai_summary_en}
                </p>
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
          {project && tab === "kss" && (
            <>
              <section>
                <p className="text-[13px] text-ink-2 leading-relaxed max-w-[64ch]">
                  {bg
                    ? "Количествено-стойностната сметка (КСС) показва цената на всяка позиция. Сравняваме единичните цени с пазарни диапазони за България; всичко над 1,2× тавана се отчита като надценка. Качените файлове се анализират само във вашия браузър и не се изпращат никъде."
                    : "The Bill of Quantities (КСС) prices every line item. Unit prices are compared with Bulgarian market ranges; anything above 1.2× the ceiling counts as overcharge. Files you load are analysed only in your browser and never uploaded."}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <label className="h-8 px-3.5 text-[12px] font-medium bg-ink text-paper hover:bg-ink-2 cursor-pointer inline-flex items-center transition-colors">
                    {kssBusy ? (bg ? "Обработка…" : "Processing…") : bg ? "Анализирай КСС (.xlsx, .csv)" : "Analyse a BoQ (.xlsx, .csv)"}
                    <input type="file" accept=".csv,.xlsx,.json,.txt" onChange={onKssFile} className="hidden" />
                  </label>
                  <button
                    onClick={downloadTemplate}
                    className="h-8 px-3.5 text-[12px] border border-rule-strong hover:border-ink inline-flex items-center transition-colors"
                  >
                    {bg ? "Шаблон .csv" : "Template .csv"}
                  </button>
                  {localKss && (
                    <button
                      onClick={() => {
                        setLocalKss(null);
                        setLocalName(null);
                        setKssMsg(null);
                      }}
                      className="text-[12px] text-muted hover:text-ink underline underline-offset-4"
                    >
                      {bg ? "Изчисти моя файл" : "Clear my file"}
                    </button>
                  )}
                  {kssMsg && <span className="text-[12px] text-muted">{kssMsg}</span>}
                </div>
              </section>

              {kss && kss.items.length > 0 ? (
                <>
                  <div className="eyebrow">
                    {localName
                      ? `${bg ? "Вашият файл" : "Your file"} · ${localName} · ${bg ? "не е публикуван" : "not published"}`
                      : bg
                      ? "Публикуван анализ"
                      : "Published analysis"}
                  </div>
                  <section className="grid grid-cols-3 border-y border-rule -mt-8">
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
                                    {it.market_min_eur != null && it.market_max_eur != null ? (
                                      <>
                                        <span className="mx-2 text-faint">·</span>
                                        {bg ? "пазар" : "market"} {money(it.market_min_eur)}–{money(it.market_max_eur)}
                                      </>
                                    ) : (
                                      <>
                                        <span className="mx-2 text-faint">·</span>
                                        {bg ? "няма референтна цена" : "no reference price"}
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
                  <div className="text-[14px] font-medium">{bg ? "Няма публикувана КСС" : "No published BoQ"}</div>
                  <p className="text-[12.5px] text-muted mt-2 max-w-[50ch] mx-auto leading-relaxed">
                    {bg
                      ? "Изтеглете КСС от преписката в ЦАИС ЕОП и я анализирайте тук. Поддържат се Excel (.xlsx) и CSV."
                      : "Download the BoQ from the CAIS EOP dossier and analyse it here. Excel (.xlsx) and CSV are supported."}
                  </p>
                  {project.eop_url && (
                    <a
                      href={project.eop_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block mt-4 text-[12px] underline underline-offset-4 hover:text-accent"
                    >
                      {bg ? "Отвори преписката в ЦАИС ЕОП" : "Open the CAIS EOP dossier"} ↗
                    </a>
                  )}
                </div>
              )}
            </>
          )}

          {project && (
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
          )}
        </div>
      </div>
    </div>
  );
}
