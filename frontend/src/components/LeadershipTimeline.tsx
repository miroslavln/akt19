"use client";

import React, { useMemo, useState } from "react";
import { formatMoney, LABELS } from "@/lib/i18n";
import { C, riskColor, RISK_SCALE } from "@/lib/palette";
import { Lang, Official, ProjectRow } from "@/lib/types";
import { SectionHead, Segmented, Swatch } from "@/components/ui";

interface Props {
  rows: ProjectRow[];
  officials: Record<string, Official>;
  selectedOfficialId: string | null;
  onSelectOfficial: (id: string | null) => void;
  onSelectProject: (row: ProjectRow) => void;
  lang: Lang;
}

type RoleFilter = "pm" | "mayor" | "all";
type SortMode = "count" | "flagged_pct" | "spend";

const MS_DAY = 86_400_000;
const parseDate = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

interface LaneData {
  official: Official;
  projects: ProjectRow[];
  count: number;
  flaggedCount: number;
  criticalCount: number;
  flaggedPct: number;
  spendEur: number;
  spanStartMs: number;
  spanEndMs: number;
}

function shortMonth(ts: number, lang: Lang) {
  const d = new Date(ts);
  const bg = ["яну", "фев", "мар", "апр", "май", "юни", "юли", "авг", "сеп", "окт", "ное", "дек"];
  const en = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = (lang === "bg" ? bg : en)[d.getUTCMonth()];
  const y = String(d.getUTCFullYear()).slice(2);
  return `${m} ’${y}`;
}

function shortDate(iso: string | null | undefined, lang: Lang) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return lang === "bg" ? `${d}.${m}.${y}` : `${y}-${m}-${d}`;
}

export default function LeadershipTimeline({
  rows,
  officials,
  selectedOfficialId,
  onSelectOfficial,
  onSelectProject,
  lang,
}: Props) {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("count");
  const [showAllMayors, setShowAllMayors] = useState(false);
  const [hovered, setHovered] = useState<{ row: ProjectRow; xPct: number; laneIdx: number } | null>(null);
  const t = LABELS[lang];
  const bg = lang === "bg";

  // Global time domain across all dated rows
  const { minMs, maxMs, ticks } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const r of rows) {
      if (!r.publication_date) continue;
      const ms = parseDate(r.publication_date);
      if (Number.isFinite(ms)) {
        if (ms < min) min = ms;
        if (ms > max) max = ms;
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
      max = Date.UTC(2026, 11, 24);
      min = max - 365 * MS_DAY;
    }
    // Snap to nice start/end month ticks
    const startD = new Date(min);
    const tickList: number[] = [];
    let cur = Date.UTC(startD.getUTCFullYear(), startD.getUTCMonth() + (startD.getUTCDate() > 12 ? 1 : 0), 1);
    while (cur <= max) {
      tickList.push(cur);
      const cd = new Date(cur);
      cur = Date.UTC(cd.getUTCFullYear(), cd.getUTCMonth() + 1, 1);
    }
    return { minMs: min, maxMs: max, ticks: tickList };
  }, [rows]);

  const spanTotal = Math.max(MS_DAY, maxMs - minMs);
  const toPct = (ms: number) => Math.max(0, Math.min(100, ((ms - minMs) / spanTotal) * 100));

  // Build lanes (one per official)
  const lanes = useMemo<LaneData[]>(() => {
    const groups = new Map<string, ProjectRow[]>();
    for (const r of rows) {
      if (!r.official_id || !r.publication_date) continue;
      const off = officials[r.official_id];
      if (!off) continue;
      if (roleFilter !== "all" && off.role !== roleFilter) continue;
      const arr = groups.get(r.official_id);
      if (arr) arr.push(r);
      else groups.set(r.official_id, [r]);
    }

    const list: LaneData[] = [];
    for (const [id, listRows] of groups.entries()) {
      const off = officials[id];
      const flaggedCount = listRows.filter((p) => p.risk_score >= 40).length;
      const criticalCount = listRows.filter((p) => p.risk_score >= 65).length;
      const spendEur = listRows.reduce(
        (acc, p) => acc + (p.notice_type === "modification" || p.effective_value_eur > 2_000_000_000 ? 0 : p.effective_value_eur),
        0
      );
      const sMs = Math.max(minMs, parseDate(off.start));
      const eMs = off.end ? Math.min(maxMs, parseDate(off.end)) : maxMs;
      // Sort projects chronologically then risk descending so critical bars read cleanly on top
      const sorted = [...listRows].sort((a, b) => (a.publication_date || "").localeCompare(b.publication_date || "") || a.risk_score - b.risk_score);
      list.push({
        official: off,
        projects: sorted,
        count: listRows.length,
        flaggedCount,
        criticalCount,
        flaggedPct: listRows.length ? Math.round((flaggedCount / listRows.length) * 100) : 0,
        spendEur,
        spanStartMs: sMs,
        spanEndMs: Math.max(sMs + MS_DAY, eMs),
      });
    }

    // Separate PMs (always chronological at the top when viewing "all" or "pm") and mayors (sorted by user metric)
    const pms = list.filter((l) => l.official.role === "pm").sort((a, b) => a.official.start.localeCompare(b.official.start));
    const mayors = list.filter((l) => l.official.role === "mayor").sort((a, b) => {
      if (sortMode === "flagged_pct") return b.flaggedPct - a.flaggedPct || b.count - a.count;
      if (sortMode === "spend") return b.spendEur - a.spendEur || b.count - a.count;
      return b.count - a.count || b.flaggedPct - a.flaggedPct;
    });

    if (roleFilter === "pm") return pms;
    const cappedMayors = showAllMayors ? mayors : mayors.slice(0, roleFilter === "all" ? 10 : 16);
    // Keep selected official visible even if outside top slice
    if (selectedOfficialId && !cappedMayors.some((m) => m.official.id === selectedOfficialId) && !pms.some((p) => p.official.id === selectedOfficialId)) {
      const sel = mayors.find((m) => m.official.id === selectedOfficialId);
      if (sel) cappedMayors.unshift(sel);
    }
    return [...pms, ...cappedMayors];
  }, [rows, officials, roleFilter, sortMode, showAllMayors, selectedOfficialId, minMs, maxMs]);

  const totalMayorsAvailable = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) {
      if (r.official_id && officials[r.official_id]?.role === "mayor") ids.add(r.official_id);
    }
    return ids.size;
  }, [rows, officials]);

  if (!Object.keys(officials).length || !rows.length) return null;

  return (
    <section className="py-12 border-b border-rule">
      <SectionHead
        eyebrow={`04 — ${bg ? "Хронология" : "Timeline"}`}
        title={bg ? "Отговорност във времето" : "Who was in charge"}
        note={
          bg
            ? "Всяка лента показва мандата на премиера (държавни поръчки) или кмета (общински и областни); всяка чертичка е поръчка, оцветена по ниво на риск."
            : "Each span shows the tenure of the Prime Minister (national) or Mayor (municipal & provincial); each bar is a contract coloured by fraud suspicion."
        }
        right={
          <div className="flex flex-wrap items-center gap-6">
            <Segmented
              value={roleFilter}
              onChange={setRoleFilter}
              options={[
                { id: "all", label: bg ? "Всички" : "All" },
                { id: "pm", label: bg ? "Премиери" : "PMs" },
                { id: "mayor", label: bg ? "Кметове" : "Mayors" },
              ]}
            />
            {roleFilter !== "pm" && (
              <>
                <span className="w-px h-4 bg-rule-strong hidden sm:block" />
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="field !w-[165px] !h-7 !text-[12px]"
                  aria-label="Sort timeline"
                >
                  <option value="count">{bg ? "Най-много поръчки" : "Most contracts"}</option>
                  <option value="flagged_pct">{bg ? "Най-висок % риск" : "Highest risk %"}</option>
                  <option value="spend">{bg ? "Най-голям бюджет" : "Largest spend"}</option>
                </select>
              </>
            )}
          </div>
        }
      />

      {/* Timeline axis header */}
      <div className="bg-surface border border-rule">
        <div className="grid grid-cols-[190px_minmax(0,1fr)] md:grid-cols-[240px_minmax(0,1fr)_96px] border-b border-ink text-[10.5px] text-muted">
          <div className="eyebrow py-2.5 pl-4 pr-3">{bg ? "Лице на поста" : "Official in charge"}</div>
          <div className="relative h-8 border-l border-rule">
            {ticks.map((ts, idx) => {
              const left = toPct(ts);
              if (left < 2 || left > 96) return null;
              return (
                <div
                  key={ts}
                  className="absolute top-0 bottom-0 flex items-center"
                  style={{ left: `${left}%` }}
                >
                  <span className="w-px h-2 bg-rule-strong absolute bottom-0" />
                  <span
                    className={`tnum whitespace-nowrap text-[10px] ${
                      idx % 2 === 0 ? "block" : "hidden sm:block"
                    }`}
                    style={{ transform: "translateX(-50%)" }}
                  >
                    {shortMonth(ts, lang)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block eyebrow py-2.5 pr-4 text-right">{bg ? "Поръчки" : "Contracts"}</div>
        </div>

        {/* Lanes */}
        <div className="divide-y divide-rule">
          {lanes.map((lane, laneIdx) => {
            const { official } = lane;
            const isSelected = selectedOfficialId === official.id;
            const isPm = official.role === "pm";
            const showDivider = laneIdx > 0 && lanes[laneIdx - 1].official.role === "pm" && official.role === "mayor";

            const spanLeft = toPct(lane.spanStartMs);
            const spanWidth = Math.max(0.8, toPct(lane.spanEndMs) - spanLeft);

            // Group bars into 4-day buckets only for vertical stacking height calculation while keeping exact x date
            const bucketCounts = new Map<number, number>();
            const bars = lane.projects.map((p) => {
              const ms = parseDate(p.publication_date!);
              const b = Math.round(ms / (3 * MS_DAY));
              const slot = bucketCounts.get(b) || 0;
              bucketCounts.set(b, slot + 1);
              return { p, xPct: toPct(ms), slot };
            });

            const maxSlot = Math.max(1, ...bars.map((b) => b.slot + 1));
            // Compute crisp lane height so bars stay readable and uncramped
            const laneH = isPm ? 46 : Math.min(44, Math.max(30, maxSlot * 3 + 18));

            return (
              <React.Fragment key={official.id}>
                {showDivider && (
                  <div className="bg-paper px-4 py-1.5 border-y border-rule text-[10px] eyebrow flex justify-between">
                    <span>{bg ? "Местна и областна власт · Кметове" : "Local & provincial · Mayors"}</span>
                    <span>{bg ? "Мандат 2023–2027 г." : "2023–2027 term"}</span>
                  </div>
                )}
                <div
                  className={`grid grid-cols-[190px_minmax(0,1fr)] md:grid-cols-[240px_minmax(0,1fr)_96px] items-stretch transition-colors ${
                    isSelected ? "bg-paper" : "hover:bg-paper/60"
                  }`}
                >
                  {/* Official label */}
                  <button
                    onClick={() => onSelectOfficial(isSelected ? null : official.id)}
                    className="text-left py-2.5 pl-4 pr-3 flex flex-col justify-center min-w-0 group"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="text-[12.5px] font-medium truncate group-hover:underline underline-offset-4"
                        style={{ color: isSelected ? C.accent : C.ink }}
                      >
                        {bg ? official.name_bg : official.name_en}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-muted truncate mt-0.5">
                      {isPm ? (bg ? "Премиер" : "PM") : bg ? official.city_bg : official.city_en}
                      <span className="mx-1 text-faint">·</span>
                      <span>{bg ? official.party_bg : official.party_en}</span>
                    </div>
                  </button>

                  {/* Timeline span + project bars */}
                  <div className="relative border-l border-rule" style={{ height: laneH }}>
                    {/* Vertical month gridlines */}
                    {ticks.map((ts) => (
                      <div
                        key={ts}
                        className="absolute top-0 bottom-0 w-px bg-rule/55 pointer-events-none"
                        style={{ left: `${toPct(ts)}%` }}
                      />
                    ))}

                    {/* Person tenure span band */}
                    <div
                      className="absolute top-1.5 bottom-1.5 pointer-events-none"
                      style={{
                        left: `${spanLeft}%`,
                        width: `${spanWidth}%`,
                        background: isPm ? "rgba(20, 20, 20, 0.055)" : "rgba(20, 20, 20, 0.03)",
                        borderLeft: `1.5px solid ${C.ink}`,
                        borderRight: official.end ? `1.5px solid ${C.ink}` : `1px dashed ${C.ruleStrong}`,
                      }}
                    />

                    {/* Project bars color-coded by fraud suspicion */}
                    {bars.map(({ p, xPct, slot }) => {
                      const isHov = hovered?.row.external_id === p.external_id;
                      const barColor = riskColor(p.risk_score);
                      const barH = isPm
                        ? Math.min(laneH - 14, Math.max(8, Math.round(6 + (p.risk_score / 100) * 26)))
                        : Math.min(laneH - 12, Math.max(7, Math.round(6 + (p.risk_score / 100) * 22)));
                      // Small horizontal jitter if stacked high
                      const jitter = slot > 0 ? ((slot % 3) - 1) * 0.14 : 0;

                      return (
                        <button
                          key={p.external_id}
                          type="button"
                          onClick={() => onSelectProject(p)}
                          onMouseEnter={() => setHovered({ row: p, xPct, laneIdx })}
                          onMouseLeave={() => setHovered(null)}
                          aria-label={p.title_bg}
                          className="absolute bottom-2 cursor-pointer transition-transform focus:outline-none"
                          style={{
                            left: `${Math.max(0.2, Math.min(99.6, xPct + jitter))}%`,
                            width: isHov ? 5 : p.risk_score >= 65 ? 3.5 : 2.5,
                            height: isHov ? Math.min(laneH - 6, barH + 5) : barH,
                            background: isHov ? C.ink : barColor,
                            transform: "translateX(-50%)",
                            zIndex: isHov ? 20 : p.risk_score >= 65 ? 5 : 2,
                            opacity: isHov ? 1 : p.risk_score >= 40 ? 0.92 : 0.72,
                          }}
                        />
                      );
                    })}

                    {/* Floating tooltip anchored to hovered bar */}
                    {hovered && hovered.laneIdx === laneIdx && (
                      <div
                        className="absolute z-30 pointer-events-none bg-surface border border-ink px-3 py-2.5 shadow-sm w-[270px] fade-in"
                        style={{
                          bottom: laneH + 4,
                          left: hovered.xPct > 65 ? undefined : `${Math.max(0, hovered.xPct)}%`,
                          right: hovered.xPct > 65 ? `${Math.max(0, 100 - hovered.xPct)}%` : undefined,
                        }}
                      >
                        <div className="eyebrow flex items-center justify-between gap-2">
                          <span className="tnum normal-case tracking-normal">{shortDate(hovered.row.publication_date, lang)}</span>
                          <span className="tnum font-medium" style={{ color: riskColor(hovered.row.risk_score) }}>
                            {hovered.row.risk_score}/100
                          </span>
                        </div>
                        <div className="text-[12px] font-medium leading-snug mt-1 line-clamp-2 text-ink">
                          {hovered.row.title_bg}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted mt-1.5 tnum">
                          <span className="truncate pr-2">{hovered.row.buyer_name}</span>
                          <span className="text-ink shrink-0">{formatMoney(hovered.row.effective_value_eur, true)}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right summary metric */}
                  <div className="hidden md:flex flex-col justify-center items-end pr-4 py-2 text-right tnum">
                    <div className="text-[13px] font-medium text-ink">
                      {lane.count}
                      {lane.flaggedCount > 0 && (
                        <span className="text-[11px] ml-1.5" style={{ color: RISK_SCALE[4] }}>
                          {lane.flaggedPct}%
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-muted">{formatMoney(lane.spendEur, true)}</div>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Footer legend & expand toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 mt-3">
        <div className="flex flex-wrap items-center gap-4">
          <Swatch color={RISK_SCALE[1]} label={t.low} />
          <Swatch color={RISK_SCALE[2]} label={t.medium} />
          <Swatch color={RISK_SCALE[3]} label={t.high} />
          <Swatch color={RISK_SCALE[4]} label={t.critical} />
          <span className="text-[11px] text-muted">
            {bg ? "Кликнете чертичка за детайли или име за филтър" : "Click any bar for details or a name to filter"}
          </span>
        </div>

        {roleFilter !== "pm" && totalMayorsAvailable > (roleFilter === "all" ? 10 : 16) && (
          <button
            onClick={() => setShowAllMayors((v) => !v)}
            className="text-[12px] text-ink underline underline-offset-4 hover:text-accent transition-colors"
          >
            {showAllMayors
              ? bg
                ? "Покажи по-малко"
                : "Show fewer"
              : bg
              ? `Покажи всички ${totalMayorsAvailable} кметове`
              : `Show all ${totalMayorsAvailable} mayors`}
          </button>
        )}
      </div>
    </section>
  );
}
