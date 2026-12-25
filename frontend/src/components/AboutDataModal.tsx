"use client";

import React from "react";
import { DataIndex, Lang } from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  meta: Pick<DataIndex, "generated_at" | "window" | "demo"> | null;
  total: number;
}

export default function AboutDataModal({ open, onClose, lang, meta, total }: Props) {
  if (!open) return null;
  const bg = lang === "bg";
  const since = meta?.window.since ? `${meta.window.since.slice(6, 8)}.${meta.window.since.slice(4, 6)}.${meta.window.since.slice(0, 4)}` : "—";
  const updated = meta ? new Date(meta.generated_at).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "—";

  const rows: [string, string][] = [
    [bg ? "Последно обновяване" : "Last updated", updated],
    [bg ? "Период" : "Period", bg ? `от ${since} досега` : `since ${since}`],
    [bg ? "Обявления в TED" : "TED notices", (meta?.window.ted_notices ?? 0).toLocaleString("bg-BG")],
    [bg ? "Поръчки в сайта" : "Contracts on site", total.toLocaleString("bg-BG")],
    [bg ? "Обхват" : "Scope", bg ? "Строителство (CPV 45*), възложители в България" : "Construction (CPV 45*), Bulgarian contracting authorities"],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4 fade-in" onClick={onClose}>
      <div className="w-full max-w-[600px] bg-surface border border-rule" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between px-7 pt-6 pb-5 border-b border-rule">
          <div>
            <div className="eyebrow">{bg ? "Методология" : "Methodology"}</div>
            <h2 className="mt-2 text-[18px] font-medium tracking-[-0.01em]">{bg ? "За данните" : "About the data"}</h2>
          </div>
          <button onClick={onClose} className="text-[12px] text-muted hover:text-ink">
            {bg ? "Затвори" : "Close"} ✕
          </button>
        </div>

        <dl className="px-7 py-2">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 py-2.5 border-b border-rule last:border-b-0 text-[13px]">
              <dt className="text-muted">{k}</dt>
              <dd className="tnum">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="px-7 py-6 border-t border-rule space-y-3 text-[12.5px] leading-relaxed text-ink-2">
          <p>
            {bg
              ? "Сайтът е статичен и се обновява автоматично веднъж седмично: обявленията се изтеглят от TED (където ЦАИС ЕОП публикува поръчките над праговете на ЕС), класифицират се по ниво на управление и област и се оценяват по индикатори за риск. Обединенията (ДЗЗД) се разгръщат до реалните дружества по 9-цифрен ЕИК и се проверяват в Търговския регистър (ЕПЗЕУ) и EU VIES."
              : "The site is static and refreshes automatically once a week: notices are pulled from TED (where CAIS EOP publishes above-EU-threshold contracts), classified by level of government and province, and scored on risk indicators. Joint ventures (ДЗЗД) are unmasked to their constituent 9-digit UIC firms and cross-checked against Bulgaria's Commercial Register and EU VIES."}
          </p>
          <p>
            {bg
              ? "Местоположенията на картата са приблизителни (центърът на общината или областта). Поръчки под праговете на ЕС не винаги присъстват в TED."
              : "Map locations are approximate (municipality or province centre). Below-threshold contracts are not always present in TED."}
          </p>
          <p className="text-muted">
            {bg
              ? "Индексът на риска е сигнал за проверка, а не доказателство за нарушение."
              : "The risk index is a prompt for scrutiny, not proof of wrongdoing."}
          </p>
        </div>
      </div>
    </div>
  );
}
