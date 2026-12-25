"use client";

import React, { useMemo, useState } from "react";
import { formatMoney, LABELS } from "@/lib/i18n";
import { C, RISK_SCALE } from "@/lib/palette";
import { ChronologyData, ChronologyYearBucket, Lang } from "@/lib/types";
import { SectionHead, Segmented, Swatch } from "@/components/ui";

interface Props {
  chronology: ChronologyData | null;
  selectedOblast: string | null;
  selectedOfficialId: string | null;
  liveOfficialIds: Set<string>;
  onSelectOfficial: (id: string | null) => void;
  lang: Lang;
}

type MetricMode = "count" | "spend";

const parseDate = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

function formatShortTermDate(iso: string | null, lang: Lang): string {
  if (!iso) return lang === "bg" ? "днес" : "present";
  const [y, m] = iso.slice(0, 10).split("-");
  const bg = ["яну", "фев", "мар", "апр", "май", "юни", "юли", "авг", "сеп", "окт", "ное", "дек"];
  const en = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${(lang === "bg" ? bg : en)[idx]} ${y}`;
}

export default function LeadershipTimeline({
  chronology,
  selectedOblast,
  selectedOfficialId,
  liveOfficialIds,
  onSelectOfficial,
  lang,
}: Props) {
  const [manualScope, setManualScope] = useState<string | null>(null);
  const [metric, setMetric] = useState<MetricMode>("count");
  const [hoveredYear, setHoveredYear] = useState<number | null>(null);
  const t = LABELS[lang];
  const bg = lang === "bg";

  // Sync automatically when user clicks an oblast on the map (unless they manually picked another scope)
  const scopeKey = useMemo(() => {
    if (!chronology) return "national";
    if (selectedOblast && chronology.scopes[selectedOblast] && !manualScope) return selectedOblast;
    if (manualScope && chronology.scopes[manualScope]) return manualScope;
    return "national";
  }, [chronology, selectedOblast, manualScope]);

  // Reset manual override when map selection changes
  const [lastOblast, setLastOblast] = useState<string | null>(selectedOblast);
  if (lastOblast !== selectedOblast) {
    setLastOblast(selectedOblast);
    setManualScope(null);
  }

  const scopeOptions = useMemo(() => {
    if (!chronology) return [];
    const entries = Object.entries(chronology.scopes);
    const nat = entries.filter(([k]) => k === "national");
    const cities = entries
      .filter(([k, s]) => k !== "national" && s.total > 0)
      .sort((a, b) => b[1].total - a[1].total);
    return [...nat, ...cities];
  }, [chronology]);

  if (!chronology || !chronology.scopes[scopeKey]) return null;

  const scope = chronology.scopes[scopeKey];
  const years = chronology.years;
  const startMs = parseDate(chronology.start_date);
  const endMs = parseDate(chronology.end_date);
  const totalMs = Math.max(1, endMs - startMs);
  const toPct = (ms: number) => Math.max(0, Math.min(100, ((ms - startMs) / totalMs) * 100));

  const bucketTotal = (b: ChronologyYearBucket) =>
    metric === "count"
      ? b.low + b.medium + b.high + b.critical
      : b.spend_low + b.spend_medium + b.spend_high + b.spend_critical;

  const maxY = Math.max(1, ...scope.years.map(bucketTotal));
  // Round nice Y-axis ceiling
  const niceMax = (() => {
    const exp = Math.pow(10, Math.floor(Math.log10(maxY)));
    const frac = maxY / exp;
    const step = frac <= 1.2 ? 1.2 : frac <= 1.5 ? 1.5 : frac <= 2 ? 2 : frac <= 3 ? 3 : frac <= 5 ? 5 : frac <= 8 ? 8 : 10;
    return Math.ceil(step * exp);
  })();

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(niceMax * r));

  // Filter tenures overlapping [start_date, end_date] and assign stagger rows so short PM terms never overlap
  const visibleTenures = scope.tenures
    .map((off) => {
      const rawStart = parseDate(off.start);
      const rawEnd = off.end ? parseDate(off.end) : endMs;
      if (rawEnd < startMs || rawStart > endMs) return null;
      const clampedStart = Math.max(startMs, rawStart);
      const clampedEnd = Math.min(endMs, rawEnd);
      const leftPct = toPct(clampedStart);
      const rightPct = toPct(clampedEnd);
      return {
        official: off,
        leftPct,
        widthPct: Math.max(0.8, rightPct - leftPct),
        startsBeforeWindow: rawStart < startMs,
        isOngoing: !off.end,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Assign each tenure to the lowest non-overlapping row (taking label width into account for short terms)
  const laneRows: { endPct: number }[] = [];
  const placedTenures = visibleTenures.map((item) => {
    const labelFootprint = Math.max(item.widthPct, 17);
    let rowIdx = laneRows.findIndex((r) => r.endPct <= item.leftPct + 0.5);
    if (rowIdx === -1) {
      rowIdx = laneRows.length;
      laneRows.push({ endPct: item.leftPct + labelFootprint });
    } else {
      laneRows[rowIdx].endPct = Math.max(laneRows[rowIdx].endPct, item.leftPct + labelFootprint);
    }
    return { ...item, rowIdx };
  });

  // Distinct handoff dates strictly inside the chart window for vertical dashed reference lines
  const handoffPcts = visibleTenures
    .map((tItem) => tItem.leftPct)
    .filter((p) => p > 1 && p < 99);

  const hoveredBucket = hoveredYear != null ? scope.years.find((y) => y.year === hoveredYear) || null : null;

  return (
    <section className="py-12 border-b border-rule">
      <SectionHead
        eyebrow={`04 — ${bg ? "Хронология" : "Chronology"} · ${years[0]}–${years[years.length - 1]}`}
        title={
          bg
            ? `Проекти по години и отговорни лица (${scope.label_bg})`
            : `Projects by year & official in charge (${scope.label_en})`
        }
        note={
          bg
            ? "По оста X са годините, по оста Y — съставният обем на всички поръчки по ниво на риск; отдолу е показан мандатът на премиера или кмета (начало и край)."
            : "X-axis shows each year, Y-axis shows the composite of all contracts coloured by fraud suspicion; directly below are the officials in charge with term start and end dates."
        }
        right={
          <div className="flex flex-wrap items-center gap-5">
            <select
              value={scopeKey}
              onChange={(e) => setManualScope(e.target.value)}
              className="field !w-[230px] !h-8 !text-[12.5px]"
              aria-label={bg ? "Избери ниво или град" : "Select national or city"}
            >
              {scopeOptions.map(([key, sc]) => (
                <option key={key} value={key}>
                  {bg ? sc.label_bg : sc.label_en} ({sc.total.toLocaleString("bg-BG")})
                </option>
              ))}
            </select>
            <span className="w-px h-4 bg-rule-strong hidden sm:block" />
            <Segmented
              value={metric}
              onChange={setMetric}
              options={[
                { id: "count", label: bg ? "Брой поръчки" : "Contracts" },
                { id: "spend", label: bg ? "Стойност €" : "Spend €" },
              ]}
            />
          </div>
        }
      />

      <div className="bg-surface border border-rule p-5 sm:p-6">
        {/* Upper chart area: Y-axis + Composite stacked columns per year */}
        <div className="grid grid-cols-[62px_minmax(0,1fr)] gap-x-3 pt-7">
          {/* Y-axis labels */}
          <div className="relative h-[240px] text-[10.5px] text-muted tnum select-none">
            {yTicks.map((val) => {
              const bottomPct = (val / niceMax) * 100;
              return (
                <span
                  key={val}
                  className="absolute right-1 whitespace-nowrap"
                  style={{ bottom: `calc(${bottomPct}% - 6px)` }}
                >
                  {metric === "count" ? val.toLocaleString("bg-BG") : formatMoney(val, true)}
                </span>
              );
            })}
          </div>

          {/* Plot canvas */}
          <div className="relative h-[240px] border-b border-ink">
            {/* Horizontal Y gridlines */}
            {yTicks.slice(1).map((val) => (
              <div
                key={val}
                className="absolute left-0 right-0 border-t border-rule/80 pointer-events-none"
                style={{ bottom: `${(val / niceMax) * 100}%` }}
              />
            ))}

            {/* Vertical leadership handoff dashed lines */}
            {handoffPcts.map((pct, i) => (
              <div
                key={`h-${i}`}
                className="absolute top-0 bottom-0 border-l border-dashed border-ink/25 pointer-events-none"
                style={{ left: `${pct}%` }}
              />
            ))}

            {/* Yearly composite stacked columns */}
            <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}>
              {scope.years.map((b) => {
                const tot = bucketTotal(b);
                const flaggedCnt = b.high + b.critical;
                const totalCnt = b.low + b.medium + b.high + b.critical;
                const flaggedPct = totalCnt > 0 ? Math.round((flaggedCnt / totalCnt) * 100) : 0;

                const segs =
                  metric === "count"
                    ? [
                        { key: "low", val: b.low, color: RISK_SCALE[1] },
                        { key: "medium", val: b.medium, color: RISK_SCALE[2] },
                        { key: "high", val: b.high, color: RISK_SCALE[3] },
                        { key: "critical", val: b.critical, color: RISK_SCALE[4] },
                      ]
                    : [
                        { key: "low", val: b.spend_low, color: RISK_SCALE[1] },
                        { key: "medium", val: b.spend_medium, color: RISK_SCALE[2] },
                        { key: "high", val: b.spend_high, color: RISK_SCALE[3] },
                        { key: "critical", val: b.spend_critical, color: RISK_SCALE[4] },
                      ];

                const colH = (tot / niceMax) * 100;
                const isHov = hoveredYear === b.year;

                return (
                  <div
                    key={b.year}
                    onMouseEnter={() => setHoveredYear(b.year)}
                    onMouseLeave={() => setHoveredYear(null)}
                    className="relative h-full cursor-default group"
                  >
                    {/* Stacked composite bar anchored strictly to Y-axis scale (bottom=low -> top=critical) */}
                    <div
                      className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[72%] max-w-[84px] flex flex-col-reverse overflow-hidden transition-opacity"
                      style={{
                        height: `${Math.max(tot > 0 ? 1.5 : 0, colH)}%`,
                        opacity: hoveredYear && !isHov ? 0.55 : 1,
                        outline: isHov ? `1.5px solid ${C.ink}` : "none",
                        outlineOffset: 1,
                      }}
                    >
                      {segs.map((s) =>
                        s.val > 0 ? (
                          <div
                            key={s.key}
                            style={{
                              height: `${(s.val / Math.max(1, tot)) * 100}%`,
                              background: s.color,
                            }}
                          />
                        ) : null
                      )}
                    </div>

                    {/* Value + flagged % caption floating cleanly just above bar top */}
                    {tot > 0 && (
                      <div
                        className="absolute left-0 right-0 text-center tnum leading-tight pointer-events-none transition-opacity"
                        style={{
                          bottom: `calc(${Math.min(100, Math.max(2, colH))}% + 5px)`,
                          opacity: hoveredYear && !isHov ? 0.45 : 1,
                        }}
                      >
                        <div className="text-[12px] font-medium text-ink">
                          {metric === "count" ? tot.toLocaleString("bg-BG") : formatMoney(tot, true)}
                        </div>
                        {flaggedCnt > 0 && (
                          <div className="text-[10px]" style={{ color: RISK_SCALE[4] }}>
                            {flaggedPct}% {bg ? "риск" : "risk"}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Hover detail card */}
            {hoveredBucket && (
              <div className="absolute top-2 right-2 z-20 bg-surface/95 backdrop-blur-sm border border-ink px-3.5 py-2.5 text-[11.5px] w-[235px] pointer-events-none fade-in">
                <div className="eyebrow flex justify-between">
                  <span>{hoveredBucket.year}</span>
                  <span className="tnum normal-case text-ink font-medium">
                    {(hoveredBucket.low + hoveredBucket.medium + hoveredBucket.high + hoveredBucket.critical).toLocaleString("bg-BG")}{" "}
                    {t.projectsWord}
                  </span>
                </div>
                <dl className="mt-2 space-y-1 tnum">
                  {[
                    { lbl: t.critical, c: RISK_SCALE[4], n: hoveredBucket.critical, s: hoveredBucket.spend_critical },
                    { lbl: t.high, c: RISK_SCALE[3], n: hoveredBucket.high, s: hoveredBucket.spend_high },
                    { lbl: t.medium, c: RISK_SCALE[2], n: hoveredBucket.medium, s: hoveredBucket.spend_medium },
                    { lbl: t.low, c: RISK_SCALE[1], n: hoveredBucket.low, s: hoveredBucket.spend_low },
                  ].map((r) => (
                    <div key={r.lbl} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-ink-2">
                        <span className="w-2 h-2 inline-block" style={{ background: r.c }} />
                        {r.lbl}
                      </span>
                      <span>
                        {r.n} <span className="text-muted">· {formatMoney(r.s, true)}</span>
                      </span>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>

        {/* X-axis Year Labels */}
        <div className="grid grid-cols-[62px_minmax(0,1fr)] gap-x-3 mt-1.5">
          <div className="eyebrow text-right pr-1 pt-0.5">{bg ? "Година" : "Year"}</div>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}>
            {years.map((yr) => (
              <div key={yr} className="text-center text-[12px] font-medium tnum text-ink">
                {yr}
              </div>
            ))}
          </div>
        </div>

        {/* Directly underneath the X-axis: Officials in charge with Start & Finish spans */}
        <div className="grid grid-cols-[62px_minmax(0,1fr)] gap-x-3 mt-5 pt-4 border-t border-rule">
          <div className="eyebrow text-right pr-1 pt-1 leading-tight">
            {scope.role === "pm" ? (bg ? "Премиер" : "PM") : bg ? "Кмет" : "Mayor"}
          </div>

          <div className="space-y-2.5">
            {Array.from({ length: Math.max(1, laneRows.length) }).map((_, rIdx) => {
              const rowItems = placedTenures.filter((pt) => pt.rowIdx === rIdx);
              return (
                <div key={rIdx} className="relative h-[50px]">
                  {/* Faint year boundaries to visually align with the columns above */}
                  {years.slice(1).map((yr, i) => (
                    <div
                      key={yr}
                      className="absolute top-0 bottom-0 border-l border-rule/55 pointer-events-none"
                      style={{ left: `${((i + 1) / years.length) * 100}%` }}
                    />
                  ))}

                  {rowItems.map(({ official, leftPct, widthPct, startsBeforeWindow, isOngoing }) => {
                    const isSelected = selectedOfficialId === official.id;
                    const canFilter = liveOfficialIds.has(official.id);
                    const startLbl = formatShortTermDate(official.start, lang);
                    const endLbl = formatShortTermDate(official.end, lang);

                    return (
                      <div
                        key={official.id}
                        className="absolute top-0 bottom-0 flex flex-col justify-start"
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      >
                        {/* Tenure span bar with explicit start & finish caps */}
                        <div
                          className="relative h-2.5 w-full"
                          style={{
                            background: isSelected ? C.accentSoft : "#eae7df",
                            borderLeft: startsBeforeWindow ? `1px dashed ${C.muted}` : `2px solid ${isSelected ? C.accent : C.ink}`,
                            borderRight: isOngoing ? `1px dashed ${C.muted}` : `2px solid ${isSelected ? C.accent : C.ink}`,
                          }}
                        />

                        {/* Official Name + Start → Finish Dates */}
                        <button
                          type="button"
                          disabled={!canFilter}
                          onClick={() => canFilter && onSelectOfficial(isSelected ? null : official.id)}
                          className={`mt-1 text-left leading-tight whitespace-nowrap ${
                            canFilter ? "cursor-pointer group" : "cursor-default"
                          }`}
                          title={`${bg ? official.name_bg : official.name_en} (${bg ? official.party_bg : official.party_en}): ${startLbl} – ${endLbl}`}
                        >
                          <div
                            className={`text-[12px] font-medium ${canFilter ? "group-hover:underline underline-offset-4" : ""}`}
                            style={{ color: isSelected ? C.accent : C.ink }}
                          >
                            {bg ? official.name_bg : official.name_en}
                          </div>
                          <div className="text-[10.5px] text-muted tnum">
                            {startLbl} → {endLbl}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 mt-3">
        <div className="flex flex-wrap items-center gap-4">
          <Swatch color={RISK_SCALE[1]} label={t.low} />
          <Swatch color={RISK_SCALE[2]} label={t.medium} />
          <Swatch color={RISK_SCALE[3]} label={t.high} />
          <Swatch color={RISK_SCALE[4]} label={t.critical} />
        </div>
        <span className="text-[11px] text-muted tnum">
          {bg
            ? `Общо ${chronology.total_notices.toLocaleString("bg-BG")} обявления (${years[0]}–${years[years.length - 1]}) · кликнете действащо лице за филтър в регистъра`
            : `Total ${chronology.total_notices.toLocaleString("en-GB")} notices (${years[0]}–${years[years.length - 1]}) · click a recent official to filter the register`}
        </span>
      </div>
    </section>
  );
}
