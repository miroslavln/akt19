"use client";

/**
 * PROTOTYPE (not committed): forensic charts.
 *  - PriceCeilingChart: mirror histogram of winning price as % of the maximum budget, single-bid vs competitive.
 *  - CaptureScatter: one dot per authority — contracts (log x) vs share won by its top company (y), size = €.
 */

import React, { useMemo, useState } from "react";
import { formatMoney, formatNumber, getGovernanceLabel } from "@/lib/i18n";
import { C, RISK_SCALE } from "@/lib/palette";
import { ForensicsData, Lang } from "@/lib/types";

const FONT = { fontFamily: "inherit" } as const;

// ───────────────────────────── 1. Price vs ceiling ─────────────────────────────

export function PriceCeilingChart({ data, lang }: { data: NonNullable<ForensicsData["price_distribution"]>; lang: Lang }) {
  const bg = lang === "bg";
  const W = 1000;
  const H = 300;
  const L = 96;
  const R = 8;
  const axisY = H / 2;
  const band = 14; // label band either side of the axis
  const maxBar = axisY - band - 18;

  const sShare = data.single.map((v) => (data.single_n ? (v / data.single_n) * 100 : 0));
  const mShare = data.multi.map((v) => (data.multi_n ? (v / data.multi_n) * 100 : 0));
  const maxShare = Math.max(1, ...sShare, ...mShare);
  const n = data.bins.length;
  const step = (W - L - R) / n;
  const bw = step * 0.72;
  const h = (v: number) => (v / maxShare) * maxBar;
  const label = (b: string, i: number) => (i === 0 ? "<85%" : i === n - 1 ? "99–100%" : `${b}%`);
  const pct = (v: number) => `${formatNumber(v, lang, 0)}%`;

  return (
    <div className="mb-8">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-rule border border-rule mb-5">
        {[
          { v: pct(data.single_near_ceiling_pct), l: bg ? "с 1 оферта са на 99–100% от максимума" : "of single-bid contracts are at 99–100% of the maximum", c: C.accent },
          { v: pct(data.multi_near_ceiling_pct), l: bg ? "с 2+ оферти са на 99–100% от максимума" : "of competitive contracts are at 99–100% of the maximum", c: C.ink },
          { v: `${formatNumber(data.single_avg_discount_pct, lang, 1)}%`, l: bg ? "средна отстъпка при 1 оферта" : "average discount with one bid", c: C.accent },
          { v: `${formatNumber(data.multi_avg_discount_pct, lang, 1)}%`, l: bg ? "средна отстъпка при 2+ оферти" : "average discount with 2+ bids", c: C.ink },
        ].map((k) => (
          <div key={k.l} className="bg-paper px-4 py-4">
            <div className="text-[28px] leading-none font-light tnum" style={{ color: k.c }}>
              {k.v}
            </div>
            <div className="text-[11.5px] text-muted mt-2 leading-snug">{k.l}</div>
          </div>
        ))}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={FONT} role="img">
        {/* group labels */}
        <text x={0} y={axisY - band - maxBar / 2} dominantBaseline="middle" style={{ fontSize: 12, fontWeight: 500, fill: C.accent }}>
          {bg ? "1 оферта" : "1 bid"}
        </text>
        <text x={0} y={axisY - band - maxBar / 2 + 16} dominantBaseline="middle" style={{ fontSize: 10.5, fill: C.muted }}>
          {bg ? `${data.single_n} договора` : `${data.single_n} contracts`}
        </text>
        <text x={0} y={axisY + band + maxBar / 2} dominantBaseline="middle" style={{ fontSize: 12, fontWeight: 500, fill: C.ink2 }}>
          {bg ? "2+ оферти" : "2+ bids"}
        </text>
        <text x={0} y={axisY + band + maxBar / 2 + 16} dominantBaseline="middle" style={{ fontSize: 10.5, fill: C.muted }}>
          {bg ? `${data.multi_n} договора` : `${data.multi_n} contracts`}
        </text>

        {data.bins.map((b, i) => {
          const x = L + i * step + (step - bw) / 2;
          const hs = h(sShare[i]);
          const hm = h(mShare[i]);
          const last = i === n - 1;
          return (
            <g key={b}>
              <rect x={x} y={axisY - band - hs} width={bw} height={hs} fill={C.accent} opacity={last ? 1 : 0.55}>
                <title>{`${label(b, i)}: ${data.single[i]} (${pct(sShare[i])})`}</title>
              </rect>
              <rect x={x} y={axisY + band} width={bw} height={hm} fill={C.ink2} opacity={last ? 0.9 : 0.35}>
                <title>{`${label(b, i)}: ${data.multi[i]} (${pct(mShare[i])})`}</title>
              </rect>
              {(last || sShare[i] >= 8) && (
                <text x={x + bw / 2} y={axisY - band - hs - 5} textAnchor="middle" className="tnum" style={{ fontSize: 11, fontWeight: 500, fill: C.accent }}>
                  {pct(sShare[i])}
                </text>
              )}
              {(last || mShare[i] >= 8) && (
                <text x={x + bw / 2} y={axisY + band + hm + 13} textAnchor="middle" className="tnum" style={{ fontSize: 11, fontWeight: 500, fill: C.ink2 }}>
                  {pct(mShare[i])}
                </text>
              )}
              {(i === 0 || i === n - 1 || (i - 1) % 3 === 0) && (
                <text x={x + bw / 2} y={axisY} textAnchor="middle" dominantBaseline="middle" className="tnum" style={{ fontSize: 10, fill: last ? C.ink : C.muted, fontWeight: last ? 500 : 400 }}>
                  {label(b, i)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-[11.5px] text-muted leading-relaxed max-w-[90ch]">
        {bg
          ? `Цена на договора като % от максималната стойност, определена от възложителя. Височината е делът от договорите в групата. Изключени са ${data.excluded_exact_100} обявления с точно 100,00%, където възложителят е публикувал договорената цена като прогнозна.`
          : `Contract price as % of the maximum set by the authority. Bar height is the share of contracts in each group. Excludes ${data.excluded_exact_100} notices at exactly 100.00%, where the authority published the awarded price as the estimate.`}
      </p>
    </div>
  );
}

// ───────────────────────────── 2. Authority capture scatter ─────────────────────────────

type ScatterRow = [string, string, number, number, number, string, number, number];

export function CaptureScatter({
  rows,
  lang,
  onPick,
}: {
  rows: ScatterRow[];
  lang: Lang;
  onPick: (buyer: string) => void;
}) {
  const bg = lang === "bg";
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000;
  const H = 400;
  const M = { l: 44, r: 16, t: 30, b: 40 };
  const THRESH = 55;

  const { pts, ticks, xMax } = useMemo(() => {
    const maxAwards = Math.max(10, ...rows.map((r) => r[2]));
    const maxEur = Math.max(1, ...rows.map((r) => r[3]));
    const lx0 = Math.log(2.6);
    const lx1 = Math.log(maxAwards * 1.08);
    const sx = (v: number) => M.l + ((Math.log(Math.max(3, v)) - lx0) / (lx1 - lx0)) * (W - M.l - M.r);
    const sy = (v: number) => M.t + (1 - v / 100) * (H - M.t - M.b);
    // deterministic jitter so authorities with identical (awards, share) do not stack exactly
    const jit = (s: string) => {
      let hsh = 0;
      for (let i = 0; i < s.length; i++) hsh = (hsh * 31 + s.charCodeAt(i)) | 0;
      return ((hsh % 1000) / 1000) * 10 - 5;
    };
    const points = rows
      .map((r, i) => ({
        i,
        r,
        x: sx(r[2]) + jit(r[0]),
        y: sy(r[4]),
        rad: 3 + Math.sqrt(r[3] / maxEur) * 18,
        flagged: r[4] >= THRESH,
      }))
      .sort((a, b) => b.rad - a.rad); // big first, small on top
    const tks = [3, 5, 10, 20, 50, 100, 200].filter((t) => t <= maxAwards * 1.08).map((t) => ({ t, x: sx(t) }));
    return { pts: points, ticks: tks, xMax: maxAwards };
  }, [rows, M.l, M.r, M.t, M.b]);

  const sy = (v: number) => M.t + (1 - v / 100) * (H - M.t - M.b);
  const labelled = useMemo(() => {
    // greedy placement: biggest flagged first, skip any label whose box would collide with one already placed
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const out = new Set<number>();
    for (const p of pts.filter((q) => q.flagged).sort((a, b) => b.r[3] - a.r[3])) {
      if (out.size >= 8) break;
      const txt = p.r[0].length > 34 ? 34 : p.r[0].length;
      const b = { x0: p.x + p.rad + 4, x1: p.x + p.rad + 4 + txt * 6.4, y0: p.y - 8, y1: p.y + 8 };
      if (b.x1 > W - M.r) continue;
      if (boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) continue;
      boxes.push(b);
      out.add(p.i);
    }
    return out;
  }, [pts, M.r]);
  const hv = hover != null ? rows[hover] : null;
  const flaggedCount = rows.filter((r) => r[4] >= THRESH).length;

  return (
    <div className="mb-8">
      <div className="min-h-[44px] mb-3 border-l-2 pl-4 py-1" style={{ borderColor: hv ? (hv[4] >= THRESH ? RISK_SCALE[4] : C.ink) : C.rule }}>
        {hv ? (
          <>
            <div className="text-[13.5px] font-medium text-ink">{hv[0]}</div>
            <div className="text-[12px] text-muted tnum mt-0.5">
              {getGovernanceLabel(hv[1], lang)} · {hv[2]} {bg ? "договора" : "contracts"} · {formatMoney(hv[3], true)} ·{" "}
              <span style={{ color: hv[4] >= THRESH ? RISK_SCALE[4] : C.ink2, fontWeight: 500 }}>
                {formatNumber(hv[4], lang, 0)}% {bg ? "за" : "to"} {hv[5]}
              </span>{" "}
              ({hv[6]} {bg ? "договора" : "contracts"}) · {hv[7]} {bg ? "с 1 оферта" : "single-bid"}
            </div>
          </>
        ) : (
          <div className="text-[12.5px] text-muted leading-relaxed pt-1">
            {bg
              ? `${rows.length} възложители с поне 3 договора. При ${flaggedCount} от тях една фирма е взела над ${THRESH}% от парите. Посочете точка за детайли, кликнете за филтър.`
              : `${rows.length} authorities with at least 3 contracts. At ${flaggedCount} of them one company took over ${THRESH}% of the money. Hover a dot for details, click to filter.`}
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={FONT} onMouseLeave={() => setHover(null)}>
        {/* zone above threshold */}
        <rect x={M.l} y={M.t} width={W - M.l - M.r} height={sy(THRESH) - M.t} fill={C.accentSoft} opacity={0.45} />
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke={C.rule} />
            <text x={M.l - 8} y={sy(v)} textAnchor="end" dominantBaseline="middle" className="tnum" style={{ fontSize: 10.5, fill: C.muted }}>
              {v}%
            </text>
          </g>
        ))}
        <line x1={M.l} x2={W - M.r} y1={sy(THRESH)} y2={sy(THRESH)} stroke={RISK_SCALE[4]} strokeDasharray="4 3" />
        <text x={W - M.r - 4} y={sy(THRESH) - 6} textAnchor="end" style={{ fontSize: 11, fill: RISK_SCALE[4], fontWeight: 500 }}>
          {bg ? `Една фирма взима над ${THRESH}%` : `One company takes over ${THRESH}%`}
        </text>
        {ticks.map(({ t, x }) => (
          <g key={t}>
            <line x1={x} x2={x} y1={H - M.b} y2={H - M.b + 4} stroke={C.ruleStrong} />
            <text x={x} y={H - M.b + 16} textAnchor="middle" className="tnum" style={{ fontSize: 10.5, fill: C.muted }}>
              {t}
            </text>
          </g>
        ))}
        <text x={W - M.r} y={H - 6} textAnchor="end" style={{ fontSize: 10.5, fill: C.muted }}>
          {bg ? `Брой договори на възложителя → (лог. скала, до ${xMax})` : `Contracts per authority → (log scale, up to ${xMax})`}
        </text>
        <text x={M.l} y={12} style={{ fontSize: 10.5, fill: C.muted }}>
          {bg ? "↑ Дял на най-голямата фирма" : "↑ Share of the top company"}
        </text>

        {pts.map((p) => {
          const active = hover === p.i;
          const dim = hover != null && !active;
          return (
            <circle
              key={p.i}
              cx={p.x}
              cy={p.y}
              r={p.rad}
              fill={p.flagged ? RISK_SCALE[4] : C.faint}
              fillOpacity={dim ? 0.12 : p.flagged ? 0.6 : 0.35}
              stroke={active ? C.ink : p.flagged ? RISK_SCALE[4] : C.muted}
              strokeOpacity={dim ? 0.2 : 0.9}
              strokeWidth={active ? 2 : 0.75}
              style={{ cursor: "pointer", transition: "fill-opacity 120ms" }}
              onMouseEnter={() => setHover(p.i)}
              onClick={() => onPick(p.r[0])}
            />
          );
        })}

        {pts
          .filter((p) => labelled.has(p.i) && hover == null)
          .map((p) => (
            <text
              key={`l-${p.i}`}
              x={p.x + p.rad + 4}
              y={p.y}
              dominantBaseline="middle"
              style={{ fontSize: 10.5, fill: C.ink, paintOrder: "stroke", stroke: C.paper, strokeWidth: 4, strokeLinejoin: "round", pointerEvents: "none" }}
            >
              {p.r[0].length > 34 ? p.r[0].slice(0, 33) + "…" : p.r[0]}
            </text>
          ))}
      </svg>
      <p className="mt-2 text-[11.5px] text-muted leading-relaxed max-w-[90ch]">
        {bg
          ? "Размерът на точката е общата стойност на договорите. При малко договори високият дял е по-лесно постижим — най-показателни са големите точки горе вдясно."
          : "Dot size is the total contract value. With few contracts a high share is easier to reach — the most telling dots are the large ones in the upper right."}
      </p>
    </div>
  );
}
