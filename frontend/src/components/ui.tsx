"use client";

import React from "react";
import { C, riskColor, RISK_SCALE } from "@/lib/palette";

/** Text-only segmented control with an underline indicator. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "sm",
}: {
  value: T;
  options: { id: T; label: React.ReactNode }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="flex items-center gap-4">
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            className={`relative pb-1 transition-colors ${
              size === "md" ? "text-[13px]" : "text-[12px]"
            } ${active ? "text-ink font-medium" : "text-muted hover:text-ink"}`}
          >
            {o.label}
            <span
              className={`absolute left-0 right-0 -bottom-px h-[1.5px] transition-opacity ${
                active ? "bg-ink opacity-100" : "opacity-0"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

/** Small square swatch + label. */
export function Swatch({ color, label, ring = false }: { color: string; label: React.ReactNode; ring?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
      <span
        className="inline-block w-2.5 h-2.5"
        style={ring ? { border: `1.5px solid ${color}`, borderRadius: 999 } : { background: color }}
      />
      {label}
    </span>
  );
}

/** Horizontal 0–100 risk bar with four segments and a marker. */
export function RiskMeter({ score, width = 160 }: { score: number; width?: number }) {
  const pct = Math.max(0, Math.min(100, score));
  return (
    <div className="relative" style={{ width }}>
      <div className="flex h-1.5 w-full gap-px">
        <div className="flex-[20]" style={{ background: RISK_SCALE[1] }} />
        <div className="flex-[20]" style={{ background: RISK_SCALE[2] }} />
        <div className="flex-[25]" style={{ background: RISK_SCALE[3] }} />
        <div className="flex-[35]" style={{ background: RISK_SCALE[4] }} />
      </div>
      <div
        className="absolute -top-1 h-3.5 w-[2px] bg-ink"
        style={{ left: `calc(${pct}% - 1px)` }}
      />
    </div>
  );
}

/** Compact inline bar showing a 0–100 score. */
export function ScoreBar({ score }: { score: number }) {
  return (
    <div className="h-[3px] w-full bg-sunk">
      <div className="h-full" style={{ width: `${Math.max(2, Math.min(100, score))}%`, background: riskColor(score) }} />
    </div>
  );
}

/**
 * Range plot: a market/benchmark band [min, max] on a linear scale with a
 * marker for the observed value. Used for unit-cost sanity checks.
 */
export function RangePlot({
  min,
  max,
  value,
  height = 22,
  showTicks = false,
  format,
}: {
  min: number;
  max: number;
  value: number;
  height?: number;
  showTicks?: boolean;
  format?: (n: number) => string;
}) {
  const domainMax = Math.max(value, max) * 1.12;
  const x = (n: number) => `${(n / domainMax) * 100}%`;
  const over = value > max * 1.2;
  const markerColor = over ? (value > max * 1.8 ? RISK_SCALE[4] : RISK_SCALE[3]) : C.ok;

  return (
    <div className="w-full">
      <div className="relative w-full" style={{ height }}>
        <div className="absolute left-0 right-0 top-1/2 h-px bg-rule-strong" />
        <div
          className="absolute top-1/2 -translate-y-1/2"
          style={{ left: x(min), width: `calc(${x(max)} - ${x(min)})`, height: 8, background: "#d9d4c7" }}
        />
        {over && (
          <div
            className="absolute top-1/2 h-px"
            style={{ left: x(max), width: `calc(${x(value)} - ${x(max)})`, background: markerColor }}
          />
        )}
        <div
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: x(value), width: 9, height: 9, background: markerColor, boxShadow: `0 0 0 2px ${C.surface}` }}
        />
      </div>
      {showTicks && format && (
        <div className="relative h-4 text-[10px] text-muted tnum">
          <span className="absolute -translate-x-1/2" style={{ left: x(min) }}>
            {format(min)}
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: x(max) }}>
            {format(max)}
          </span>
        </div>
      )}
    </div>
  );
}

/** Section heading with eyebrow, title and optional note. */
export function SectionHead({
  eyebrow,
  title,
  note,
  right,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  note?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
      <div>
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h2 className="text-[18px] font-medium tracking-[-0.01em] text-ink">{title}</h2>
        {note && <p className="text-[12px] text-muted mt-1">{note}</p>}
      </div>
      {right}
    </div>
  );
}
