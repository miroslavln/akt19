"use client";

import React, { useMemo, useState } from "react";
import { CurrencyMode, Lang, OblastStat, Project } from "@/lib/types";
import { formatMoney, LABELS } from "@/lib/i18n";
import { BULGARIA_OBLAST_PATHS } from "@/lib/bulgariaGeoPaths";
import { C, riskColor, RISK_SCALE, SPEND_SCALE } from "@/lib/palette";
import { Segmented, Swatch } from "@/components/ui";

interface Props {
  oblasts: OblastStat[];
  projects: Project[];
  selectedOblast: string | null;
  onSelectOblast: (code: string | null) => void;
  onSelectProject: (proj: Project) => void;
  lang: Lang;
  currency: CurrencyMode;
}

// Projection matching the Eurostat GISCO NUTS-3 SVG frame (0 0 780 522)
const PROJ_COS_LAT = 0.73451322;
const PROJ_MIN_X = 16.42386732;
const PROJ_MIN_Y = -44.215663;
const PROJ_SCALE = 160.394248;
const PROJ_PAD = 22.0;

function gpsToSvg(lat: number, lon: number) {
  return {
    x: PROJ_PAD + (lon * PROJ_COS_LAT - PROJ_MIN_X) * PROJ_SCALE,
    y: PROJ_PAD + (-lat - PROJ_MIN_Y) * PROJ_SCALE,
  };
}

export default function BulgariaOblastMap({
  oblasts,
  projects,
  selectedOblast,
  onSelectOblast,
  onSelectProject,
  lang,
  currency,
}: Props) {
  const [mode, setMode] = useState<"risk" | "spend">("risk");
  const [showPins, setShowPins] = useState(true);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [hoveredProject, setHoveredProject] = useState<Project | null>(null);
  const t = LABELS[lang];

  const statByCode = useMemo(() => {
    const m: Record<string, OblastStat> = {};
    for (const o of oblasts) m[o.oblast_code] = o;
    return m;
  }, [oblasts]);

  const maxSpend = useMemo(() => Math.max(1, ...oblasts.map((o) => o.total_eur)), [oblasts]);

  const fillFor = (code: string) => {
    const st = statByCode[code];
    if (!st || st.projects_count === 0) return RISK_SCALE[0];
    if (mode === "risk") {
      return riskColor(Math.max(st.avg_risk_score, st.max_risk_score * 0.72));
    }
    const r = Math.sqrt(st.total_eur / maxSpend);
    if (r >= 0.8) return SPEND_SCALE[4];
    if (r >= 0.55) return SPEND_SCALE[3];
    if (r >= 0.3) return SPEND_SCALE[2];
    return SPEND_SCALE[1];
  };

  const shapes = useMemo(() => {
    const rest = BULGARIA_OBLAST_PATHS.filter((s) => s.code !== "BG411");
    const sofia = BULGARIA_OBLAST_PATHS.filter((s) => s.code === "BG411");
    return [...rest, ...sofia];
  }, []);

  const pins = useMemo(
    () =>
      projects
        .filter(
          (p) =>
            p.latitude != null &&
            p.longitude != null &&
            p.latitude >= 41.1 &&
            p.latitude <= 44.3 &&
            p.longitude >= 22.2 &&
            p.longitude <= 28.7
        )
        // draw alerts last so they sit on top
        .sort((a, b) => a.citizen_alerts_count - b.citizen_alerts_count || a.risk_score - b.risk_score),
    [projects]
  );

  const focusStat = hoveredCode ? statByCode[hoveredCode] : selectedOblast ? statByCode[selectedOblast] : null;

  return (
    <div>
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div>
          <div className="eyebrow mb-2">01 — {lang === "bg" ? "Карта" : "Map"}</div>
          <h2 className="text-[18px] font-medium tracking-[-0.01em]">{t.mapTitle}</h2>
          <p className="text-[12px] text-muted mt-1">{t.mapSubtitle}</p>
        </div>
        <div className="flex items-center gap-6">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { id: "risk", label: t.mapModeRisk },
              { id: "spend", label: t.mapModeSpend },
            ]}
          />
          <span className="w-px h-4 bg-rule-strong" />
          <button
            onClick={() => setShowPins((v) => !v)}
            className={`text-[12px] pb-1 inline-flex items-center gap-1.5 ${
              showPins ? "text-ink font-medium" : "text-muted hover:text-ink"
            }`}
          >
            <span
              className="inline-block w-2 h-2 rounded-full"
              style={{ background: showPins ? C.ink : "transparent", border: `1px solid ${C.ink}` }}
            />
            {t.gpsPinsToggle} <span className="tnum text-muted font-normal">{pins.length}</span>
          </button>
        </div>
      </div>

      {/* Map canvas */}
      <div className="relative bg-surface border border-rule">
        <svg viewBox="0 0 780 522" className="w-full h-auto block select-none" aria-label="Map of Bulgaria">
          <text
            x="330"
            y="36"
            textAnchor="middle"
            className="pointer-events-none"
            style={{ fontSize: 10, letterSpacing: "0.18em", fill: C.faint, fontStyle: "italic" }}
          >
            {lang === "bg" ? "р. Дунав" : "Danube"}
          </text>
          <text
            x="742"
            y="250"
            textAnchor="middle"
            transform="rotate(90 742 250)"
            className="pointer-events-none"
            style={{ fontSize: 10, letterSpacing: "0.24em", fill: C.faint, fontStyle: "italic" }}
          >
            {lang === "bg" ? "ЧЕРНО МОРЕ" : "BLACK SEA"}
          </text>

          {/* Oblast polygons */}
          <g>
            {shapes.map((s) => {
              const sel = selectedOblast === s.code;
              const hov = hoveredCode === s.code;
              const dim = selectedOblast && !sel;
              return (
                <path
                  key={s.code}
                  d={s.path}
                  fillRule="evenodd"
                  fill={fillFor(s.code)}
                  fillOpacity={dim ? 0.35 : 1}
                  stroke={sel || hov ? C.ink : C.surface}
                  strokeWidth={sel ? 1.8 : hov ? 1.2 : 0.9}
                  strokeLinejoin="round"
                  className="cursor-pointer transition-[fill-opacity] duration-150"
                  onClick={() => onSelectOblast(sel ? null : s.code)}
                  onMouseEnter={() => setHoveredCode(s.code)}
                  onMouseLeave={() => setHoveredCode(null)}
                />
              );
            })}
          </g>

          {/* Labels */}
          <g className="pointer-events-none">
            {shapes.map((s) => {
              const dim = selectedOblast && selectedOblast !== s.code;
              // Sofia City label sits above its pin cluster so dots never cover the text
              const ly = s.code === "BG411" && showPins ? s.labelY - 15 : s.labelY;
              return (
                <text
                  key={`l-${s.code}`}
                  x={s.labelX}
                  y={ly}
                  textAnchor="middle"
                  opacity={dim ? 0.35 : 1}
                  style={{
                    fontSize: s.code === "BG411" ? 8.5 : 9.5,
                    fontWeight: 500,
                    letterSpacing: "0.02em",
                    fill: C.ink2,
                    paintOrder: "stroke",
                    stroke: "rgba(255,255,255,0.85)",
                    strokeWidth: 2.6,
                    strokeLinejoin: "round",
                  }}
                >
                  {lang === "bg" ? s.labelBg : s.labelEn}
                </text>
              );
            })}
          </g>

          {/* Project pins */}
          {showPins && (
            <g>
              {pins.map((p) => {
                const { x, y } = gpsToSvg(p.latitude!, p.longitude!);
                const hov = hoveredProject?.id === p.id;
                const alert = p.citizen_alerts_count > 0;
                const kss = p.kss_overcharge_eur > 0;
                return (
                  <g
                    key={p.id}
                    transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectProject(p);
                    }}
                    onMouseEnter={() => setHoveredProject(p)}
                    onMouseLeave={() => setHoveredProject(null)}
                  >
                    <circle r={10} fill="transparent" />
                    {alert && <circle r={hov ? 9 : 7.5} fill="none" stroke={C.accent} strokeWidth={1.4} />}
                    {kss && !alert && (
                      <circle r={hov ? 7 : 5.5} fill="none" stroke={C.ink} strokeWidth={0.9} strokeDasharray="1.6 1.6" />
                    )}
                    <circle
                      r={hov ? 3.8 : 2.8}
                      fill={alert ? C.accent : C.ink}
                      stroke={C.surface}
                      strokeWidth={1}
                    />
                  </g>
                );
              })}
            </g>
          )}
        </svg>

        {/* Floating inspector */}
        {(hoveredProject || focusStat) && (
          <div className="absolute top-3 left-3 w-[260px] bg-surface/95 backdrop-blur-sm border border-rule p-3.5 pointer-events-none fade-in">
            {hoveredProject ? (
              <>
                <div className="eyebrow">
                  {lang === "bg" ? hoveredProject.oblast_name_bg : hoveredProject.oblast_name_en} ·{" "}
                  <span className="tnum normal-case tracking-normal">
                    {hoveredProject.latitude?.toFixed(3)}, {hoveredProject.longitude?.toFixed(3)}
                  </span>
                </div>
                <div className="text-[12.5px] font-medium leading-snug mt-1.5 line-clamp-3">
                  {hoveredProject.title_bg}
                </div>
                <dl className="grid grid-cols-2 gap-y-1.5 mt-3 text-[11.5px]">
                  <dt className="text-muted">{t.colValue}</dt>
                  <dd className="text-right tnum">{formatMoney(hoveredProject.effective_value_eur, currency, true)}</dd>
                  <dt className="text-muted">{t.colRisk}</dt>
                  <dd className="text-right tnum font-medium">{hoveredProject.risk_score}/100</dd>
                  {hoveredProject.kss_overcharge_eur > 0 && (
                    <>
                      <dt className="text-muted">{t.kssOverchargeCard}</dt>
                      <dd className="text-right tnum text-accent">
                        +{formatMoney(hoveredProject.kss_overcharge_eur, currency, true)}
                      </dd>
                    </>
                  )}
                  {hoveredProject.citizen_alerts_count > 0 && (
                    <>
                      <dt className="text-muted">{t.citizenGroundTruthCard}</dt>
                      <dd className="text-right tnum text-accent">{hoveredProject.citizen_alerts_count}</dd>
                    </>
                  )}
                </dl>
              </>
            ) : focusStat ? (
              <>
                <div className="eyebrow">{focusStat.oblast_code}</div>
                <div className="text-[15px] font-medium mt-1">
                  {lang === "bg" ? focusStat.name_bg : focusStat.name_en}
                </div>
                <dl className="grid grid-cols-2 gap-y-1.5 mt-3 text-[11.5px]">
                  <dt className="text-muted">{lang === "bg" ? "Поръчки" : "Contracts"}</dt>
                  <dd className="text-right tnum">{focusStat.projects_count}</dd>
                  <dt className="text-muted">{t.colValue}</dt>
                  <dd className="text-right tnum">{formatMoney(focusStat.total_eur, currency, true)}</dd>
                  <dt className="text-muted">{lang === "bg" ? "Рискови" : "Flagged"}</dt>
                  <dd className="text-right tnum">{focusStat.flagged_count}</dd>
                  <dt className="text-muted">{lang === "bg" ? "Макс. индекс" : "Max index"}</dt>
                  <dd className="text-right tnum font-medium">{focusStat.max_risk_score}</dd>
                </dl>
              </>
            ) : null}
          </div>
        )}

        {selectedOblast && (
          <button
            onClick={() => onSelectOblast(null)}
            className="absolute top-3 right-3 text-[11.5px] bg-surface border border-rule px-2.5 py-1.5 hover:border-ink transition-colors"
          >
            ← {t.clearOblast}
          </button>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 mt-3">
        <div className="flex flex-wrap items-center gap-4">
          {mode === "risk" ? (
            <>
              <Swatch color={RISK_SCALE[1]} label={t.low} />
              <Swatch color={RISK_SCALE[2]} label={t.medium} />
              <Swatch color={RISK_SCALE[3]} label={t.high} />
              <Swatch color={RISK_SCALE[4]} label={t.critical} />
              <Swatch color={RISK_SCALE[0]} label={t.noData} />
            </>
          ) : (
            <div className="flex items-center gap-2 text-[11px] text-muted">
              <span>{lang === "bg" ? "По-малко" : "Less"}</span>
              <div className="flex">
                {SPEND_SCALE.slice(1).map((c) => (
                  <span key={c} className="w-6 h-2.5" style={{ background: c }} />
                ))}
              </div>
              <span>{lang === "bg" ? "Повече средства" : "More spend"}</span>
            </div>
          )}
        </div>
        {showPins && (
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-ink inline-block" />
              {lang === "bg" ? "Обект" : "Site"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full inline-block border border-dashed border-ink" />
              {lang === "bg" ? "Надценка по КСС" : "BoQ overcharge"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full inline-block" style={{ border: `1.5px solid ${C.accent}` }} />
              {lang === "bg" ? "Сигнал от терен" : "Site alert"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
