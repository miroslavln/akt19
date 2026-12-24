"use client";

import React, { useState } from "react";
import { CurrencyMode, Lang, OblastStat, Project } from "@/lib/types";
import { formatMoney, LABELS } from "@/lib/i18n";
import { BULGARIA_OBLAST_PATHS } from "@/lib/bulgariaGeoPaths";

interface Props {
  oblasts: OblastStat[];
  projects: Project[];
  selectedOblast: string | null;
  onSelectOblast: (code: string | null) => void;
  onSelectProject: (proj: Project) => void;
  lang: Lang;
  currency: CurrencyMode;
}

// Exact projection matching Eurostat GISCO NUTS-3 Bulgaria SVG coordinate frame (0 0 780 522)
const PROJ_COS_LAT = 0.73451322;
const PROJ_MIN_X = 16.42386732;
const PROJ_MIN_Y = -44.215663;
const PROJ_SCALE = 160.394248;
const PROJ_PAD = 22.0;

function gpsToSvg(lat: number, lon: number): { x: number; y: number } {
  const x = PROJ_PAD + (lon * PROJ_COS_LAT - PROJ_MIN_X) * PROJ_SCALE;
  const y = PROJ_PAD + (-lat - PROJ_MIN_Y) * PROJ_SCALE;
  return { x, y };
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
  const [showPins, setShowPins] = useState<boolean>(true);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [hoveredProject, setHoveredProject] = useState<Project | null>(null);
  const t = LABELS[lang];

  const statByCode = React.useMemo(() => {
    const map: Record<string, OblastStat> = {};
    for (const o of oblasts) map[o.oblast_code] = o;
    return map;
  }, [oblasts]);

  const maxSpend = React.useMemo(
    () => Math.max(1, ...oblasts.map((o) => o.total_eur)),
    [oblasts]
  );

  function getFillColor(code: string): string {
    const st = statByCode[code];
    if (!st || st.projects_count === 0) return "#1e293b";

    if (mode === "risk") {
      const score = Math.max(st.avg_risk_score, st.max_risk_score * 0.72);
      if (st.critical_count > 0 || score >= 62) return "#dc2626";
      if (st.flagged_count > 0 || score >= 40) return "#ea580c";
      if (score >= 22) return "#d97706";
      return "#059669";
    } else {
      const ratio = Math.min(1, Math.sqrt(st.total_eur / maxSpend));
      if (ratio >= 0.75) return "#1d4ed8";
      if (ratio >= 0.45) return "#2563eb";
      if (ratio >= 0.2) return "#3b82f6";
      return "#60a5fa";
    }
  }

  const activeStat = hoveredCode
    ? statByCode[hoveredCode]
    : selectedOblast
    ? statByCode[selectedOblast]
    : null;

  const orderedShapes = React.useMemo(() => {
    const nonSofia = BULGARIA_OBLAST_PATHS.filter((s) => s.code !== "BG411");
    const sofia = BULGARIA_OBLAST_PATHS.filter((s) => s.code === "BG411");
    return [...nonSofia, ...sofia];
  }, []);

  const pinnedProjects = React.useMemo(
    () =>
      projects.filter(
        (p) =>
          p.latitude != null &&
          p.longitude != null &&
          p.latitude >= 41.1 &&
          p.latitude <= 44.3 &&
          p.longitude >= 22.2 &&
          p.longitude <= 28.7
      ),
    [projects]
  );

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
        <div>
          <h2 className="text-base font-semibold text-white">{t.mapTitle}</h2>
          <p className="text-xs text-slate-400">
            {lang === "bg"
              ? "Кликнете върху област за филтър или върху GPS пин за КСС одит и снимки от място"
              : "Click an Oblast to filter or click any GPS pin to inspect BoQ prices & citizen photos"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedOblast && (
            <button
              onClick={() => onSelectOblast(null)}
              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30 transition"
            >
              ✕ {t.clearOblast} (
              {statByCode[selectedOblast]?.[lang === "bg" ? "name_bg" : "name_en"]}
              )
            </button>
          )}

          <button
            onClick={() => setShowPins((v) => !v)}
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition ${
              showPins
                ? "bg-amber-500/20 text-amber-200 border-amber-400/50"
                : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
            }`}
          >
            {t.gpsPinsToggle} ({pinnedProjects.length})
          </button>

          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              onClick={() => setMode("risk")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                mode === "risk"
                  ? "bg-rose-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {t.mapModeRisk}
            </button>
            <button
              onClick={() => setMode("spend")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                mode === "spend"
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {t.mapModeSpend}
            </button>
          </div>
        </div>
      </div>

      <div className="relative w-full aspect-[780/555] bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900/90 rounded-xl border border-slate-800/80 overflow-hidden">
        <svg
          viewBox="0 0 780 555"
          className="w-full h-full select-none"
          aria-label="Map of Bulgaria by Oblast and GPS Project Pins"
        >
          <defs>
            <filter id="bg-map-shadow" x="-5%" y="-5%" width="110%" height="110%">
              <feDropShadow
                dx="0"
                dy="4"
                stdDeviation="6"
                floodColor="#000000"
                floodOpacity="0.65"
              />
            </filter>
          </defs>

          {/* Danube & Black Sea reference labels */}
          <text
            x="335"
            y="42"
            textAnchor="middle"
            className="fill-sky-500/35 italic font-medium pointer-events-none"
            style={{ fontSize: "11px", letterSpacing: "0.14em" }}
          >
            {lang === "bg" ? "р. Дунав" : "Danube River"}
          </text>
          <text
            x="735"
            y="245"
            textAnchor="middle"
            transform="rotate(78 735 245)"
            className="fill-sky-500/35 italic font-medium pointer-events-none"
            style={{ fontSize: "11.5px", letterSpacing: "0.18em" }}
          >
            {lang === "bg" ? "Черно море" : "Black Sea"}
          </text>

          {/* Official 28 Oblast Polygons */}
          <g filter="url(#bg-map-shadow)">
            {orderedShapes.map((shape) => {
              const isSelected = selectedOblast === shape.code;
              const isHovered = hoveredCode === shape.code;
              return (
                <path
                  key={shape.code}
                  d={shape.path}
                  fillRule="evenodd"
                  fill={getFillColor(shape.code)}
                  fillOpacity={
                    selectedOblast && !isSelected
                      ? 0.35
                      : isHovered
                      ? 0.98
                      : 0.85
                  }
                  stroke={
                    isSelected
                      ? "#ffffff"
                      : isHovered
                      ? "#e2e8f0"
                      : "#0f172a"
                  }
                  strokeWidth={isSelected ? 2.6 : isHovered ? 1.9 : 1.15}
                  strokeLinejoin="round"
                  onClick={() =>
                    onSelectOblast(isSelected ? null : shape.code)
                  }
                  onMouseEnter={() => setHoveredCode(shape.code)}
                  onMouseLeave={() => setHoveredCode(null)}
                  className="cursor-pointer transition-opacity duration-150"
                />
              );
            })}
          </g>

          {/* Oblast Names */}
          <g className="pointer-events-none">
            {orderedShapes.map((shape) => {
              const st = statByCode[shape.code];
              const hasProjects = st && st.projects_count > 0;
              const dimmed = selectedOblast && selectedOblast !== shape.code;
              return (
                <g key={`lbl-${shape.code}`} opacity={dimmed ? 0.42 : 0.95}>
                  <text
                    x={shape.labelX}
                    y={shape.labelY}
                    textAnchor="middle"
                    className="fill-slate-100 font-semibold"
                    style={{
                      fontSize: shape.code === "BG411" ? "9.5px" : "10px",
                      paintOrder: "stroke",
                      stroke: "#020617",
                      strokeWidth: "3.2px",
                      strokeLinejoin: "round",
                    }}
                  >
                    {lang === "bg" ? shape.labelBg : shape.labelEn}
                  </text>
                  {hasProjects && !showPins && (
                    <text
                      x={shape.labelX}
                      y={shape.labelY + 11.5}
                      textAnchor="middle"
                      className="fill-amber-200 font-bold"
                      style={{
                        fontSize: "8.8px",
                        paintOrder: "stroke",
                        stroke: "#020617",
                        strokeWidth: "2.8px",
                        strokeLinejoin: "round",
                      }}
                    >
                      {st.projects_count}
                      {lang === "bg" ? " пор." : "p"}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Exact GPS Project Pins & Citizen Ground-Truth Alert Rings */}
          {showPins && (
            <g>
              {pinnedProjects.map((proj) => {
                const { x, y } = gpsToSvg(proj.latitude!, proj.longitude!);
                const hasCitizenAlert = proj.citizen_alerts_count > 0;
                const hasKssOvercharge = proj.kss_overcharge_eur > 0;
                const isHov = hoveredProject?.id === proj.id;
                const pinFill = hasCitizenAlert
                  ? "#fef08a" // bright yellow warning beacon for citizen alert
                  : proj.risk_score >= 65
                  ? "#fca5a5"
                  : proj.risk_score >= 40
                  ? "#fdba74"
                  : "#6ee7b7";

                return (
                  <g
                    key={`pin-${proj.id}`}
                    transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectProject(proj);
                    }}
                    onMouseEnter={() => setHoveredProject(proj)}
                    onMouseLeave={() => setHoveredProject(null)}
                    className="cursor-pointer"
                  >
                    {hasCitizenAlert && (
                      <circle
                        r={isHov ? 12 : 9.5}
                        fill="none"
                        stroke="#facc15"
                        strokeWidth="2"
                        strokeOpacity="0.85"
                      />
                    )}
                    {hasKssOvercharge && !hasCitizenAlert && (
                      <circle
                        r={isHov ? 9.5 : 7.5}
                        fill="none"
                        stroke="#fb7185"
                        strokeWidth="1.6"
                        strokeOpacity="0.85"
                      />
                    )}
                    <circle
                      r={isHov ? 6 : hasCitizenAlert ? 5 : 4}
                      fill={pinFill}
                      stroke="#020617"
                      strokeWidth="1.6"
                    />
                  </g>
                );
              })}
            </g>
          )}
        </svg>

        {/* Bottom Info / Hover Strip */}
        <div className="absolute bottom-2 left-2.5 right-2.5 bg-slate-900/95 backdrop-blur border border-slate-700/80 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          {hoveredProject ? (
            <>
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] shrink-0">
                  GPS {hoveredProject.latitude?.toFixed(3)}, {hoveredProject.longitude?.toFixed(3)}
                </span>
                <span className="font-semibold text-white truncate">
                  {hoveredProject.title_bg}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-emerald-300 font-bold">
                  {formatMoney(hoveredProject.effective_value_eur, currency, true)}
                </span>
                {hoveredProject.kss_overcharge_eur > 0 && (
                  <span className="text-rose-300 font-semibold">
                    КСС +{formatMoney(hoveredProject.kss_overcharge_eur, currency, true)}
                  </span>
                )}
                {hoveredProject.citizen_alerts_count > 0 && (
                  <span className="text-amber-300 font-semibold">
                    📸 {hoveredProject.citizen_alerts_count}{" "}
                    {lang === "bg" ? "сигнал" : "field alert"}
                  </span>
                )}
              </div>
            </>
          ) : activeStat ? (
            <>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white">
                  {lang === "bg" ? activeStat.name_bg : activeStat.name_en}
                </span>
                <span className="text-slate-400">({activeStat.oblast_code})</span>
              </div>
              <div className="flex items-center gap-4">
                <span className="text-slate-300">
                  <strong className="text-white">{activeStat.projects_count}</strong>{" "}
                  {t.projectsWord}
                </span>
                <span className="text-emerald-300 font-semibold">
                  {formatMoney(activeStat.total_eur, currency, true)}
                </span>
                <span
                  className={
                    activeStat.flagged_count > 0
                      ? "text-rose-400 font-semibold"
                      : "text-slate-400"
                  }
                >
                  {activeStat.flagged_count} {t.flaggedWord} (Max{" "}
                  {activeStat.max_risk_score}/100)
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between w-full gap-2 text-slate-400">
              <span className="flex items-center gap-3">
                <span>
                  {lang === "bg"
                    ? "Посочете област или GPS пин за детайли"
                    : "Hover any Oblast or GPS pin"}
                </span>
                {showPins && (
                  <span className="text-amber-300/90 text-[11px]">
                    ◎ {lang === "bg" ? "Жълт кръг = Граждански сигнал от терен" : "Yellow halo = Citizen site alert"}
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2.5 text-[11px]">
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />{" "}
                  {t.low}
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-sm bg-amber-600 inline-block" />{" "}
                  {t.medium}
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-sm bg-orange-600 inline-block" />{" "}
                  {t.high}
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />{" "}
                  {t.critical}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
