"use client";

import React, { useState } from "react";
import { Lang } from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  onSynced: () => void;
  lang: Lang;
  apiBase: string;
}

export default function SyncUploadModal({ open, onClose, onSynced, lang, apiBase }: Props) {
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const bg = lang === "bg";

  if (!open) return null;

  async function liveSync() {
    setSyncing(true);
    setMsg(null);
    try {
      const r = await fetch(`${apiBase}/api/sync/live?limit=60`, { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || "Sync failed");
      setMsg(
        bg
          ? `${d.fetched} обявления проверени · ${d.inserted} нови · ${d.updated} обновени`
          : `${d.fetched} notices checked · ${d.inserted} new · ${d.updated} updated`
      );
      onSynced();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await fetch(`${apiBase}/api/ingest/ocds`, { method: "POST", body: form });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || "Upload failed");
      setMsg(
        bg
          ? `${d.filename}: ${d.inserted} нови · ${d.updated} обновени поръчки`
          : `${d.filename}: ${d.inserted} new · ${d.updated} updated contracts`
      );
      onSynced();
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4 fade-in" onClick={onClose}>
      <div className="w-full max-w-[560px] bg-surface border border-rule" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between px-7 pt-6 pb-5 border-b border-rule">
          <div>
            <div className="eyebrow">{bg ? "Данни" : "Data"}</div>
            <h2 className="mt-2 text-[18px] font-medium tracking-[-0.01em]">
              {bg ? "Обновяване на данните" : "Update the data"}
            </h2>
          </div>
          <button onClick={onClose} className="text-[12px] text-muted hover:text-ink">
            {bg ? "Затвори" : "Close"} ✕
          </button>
        </div>

        <div className="divide-y divide-rule">
          <div className="px-7 py-6 grid grid-cols-[28px_minmax(0,1fr)] gap-x-3">
            <span className="text-[11px] text-faint tnum pt-0.5">01</span>
            <div>
              <h3 className="text-[14px] font-medium">{bg ? "Синхронизация с ЦАИС ЕОП" : "Sync with CAIS EOP"}</h3>
              <p className="text-[12.5px] text-ink-2 leading-relaxed mt-1.5">
                {bg
                  ? "Изтегля най-новите обявления за строителство (CPV 45*), публикувани от ЦАИС ЕОП в TED, и преизчислява индекса на риска."
                  : "Fetches the latest construction notices (CPV 45*) published by CAIS EOP to TED and recalculates the risk index."}
              </p>
              <button
                onClick={liveSync}
                disabled={syncing}
                className="mt-4 h-8 px-3.5 text-[12px] font-medium bg-ink text-paper hover:bg-ink-2 disabled:opacity-40 transition-colors"
              >
                {syncing ? (bg ? "Синхронизиране…" : "Syncing…") : bg ? "Синхронизирай" : "Sync now"}
              </button>
            </div>
          </div>

          <div className="px-7 py-6 grid grid-cols-[28px_minmax(0,1fr)] gap-x-3">
            <span className="text-[11px] text-faint tnum pt-0.5">02</span>
            <div>
              <h3 className="text-[14px] font-medium">{bg ? "Импорт на OCDS файл" : "Import an OCDS file"}</h3>
              <p className="text-[12.5px] text-ink-2 leading-relaxed mt-1.5">
                {bg
                  ? "JSON пакет по стандарта Open Contracting от aop.bg или data.egov.bg — включително подпрагови общински поръчки."
                  : "An Open Contracting JSON package from aop.bg or data.egov.bg — including below-threshold municipal contracts."}
              </p>
              <label className="mt-4 h-8 px-3.5 text-[12px] border border-rule-strong hover:border-ink cursor-pointer inline-flex items-center transition-colors">
                {uploading ? (bg ? "Обработка…" : "Processing…") : bg ? "Избери .json файл" : "Choose .json file"}
                <input type="file" accept=".json,application/json" onChange={upload} className="hidden" />
              </label>
            </div>
          </div>
        </div>

        {msg && <div className="px-7 py-4 border-t border-rule text-[12px] text-ink-2 bg-paper tnum">{msg}</div>}
      </div>
    </div>
  );
}
