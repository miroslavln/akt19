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
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  async function handleLiveSync() {
    setSyncing(true);
    setStatusMsg(null);
    try {
      const resp = await fetch(`${apiBase}/api/sync/live?limit=60`, { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || "Sync failed");
      setStatusMsg(
        lang === "bg"
          ? `Успешна синхронизация: ${data.fetched} поръчки проверени (${data.inserted} нови, ${data.updated} обновени).`
          : `Synced ${data.fetched} live Bulgarian notices (${data.inserted} new, ${data.updated} updated).`
      );
      onSynced();
    } catch (e: unknown) {
      setStatusMsg(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const resp = await fetch(`${apiBase}/api/ingest/ocds`, {
        method: "POST",
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || "OCDS upload failed");
      setStatusMsg(
        lang === "bg"
          ? `Импортиран OCDS файл (${data.filename}): ${data.inserted} нови, ${data.updated} обновени поръчки.`
          : `Imported CAIS EOP OCDS file (${data.filename}): ${data.inserted} new, ${data.updated} updated.`
      );
      onSynced();
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            {lang === "bg"
              ? "Синхронизация с ЦАИС ЕОП / Импорт на OCDS"
              : "Live CAIS EOP Sync & OCDS JSON Import"}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white font-bold">
            ✕
          </button>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            1. {lang === "bg" ? "Автоматична синхронизация в реално време" : "Live Bulgarian Public Works Feed"}
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            {lang === "bg"
              ? "Извлича последните български обществени поръчки за строителство (CPV 45*), огледално публикувани от ЦАИС ЕОП в европейския регистър TED eForms, и автоматично изчислява риск индекса."
              : "Fetches the latest live Bulgarian construction & public works notices (CPV 45*) mirrored from CAIS EOP to EU TED eForms and runs automated fraud & unit-cost checks."}
          </p>
          <button
            onClick={handleLiveSync}
            disabled={syncing}
            className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition"
          >
            {syncing
              ? lang === "bg"
                ? "Извличане на поръчки..."
                : "Syncing live tenders..."
              : lang === "bg"
              ? "↻ Изтегли последните поръчки за България"
              : "↻ Sync Latest Live Bulgarian Tenders"}
          </button>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            2. {lang === "bg" ? "Директен импорт на OCDS JSON от ЦАИС ЕОП / АОП" : "Upload Raw CAIS EOP / AOP OCDS JSON"}
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            {lang === "bg"
              ? "Качете дневен или годишен JSON пакет по стандарта OCDS (Open Contracting Data Standard), свален от aop.bg или data.egov.bg (вкл. подпрагови общински поръчки)."
              : "Upload any daily or archival OCDS JSON release/record package downloaded from aop.bg or data.egov.bg (including sub-threshold local municipal tenders)."}
          </p>
          <label className="block w-full text-center py-2.5 px-4 rounded-lg border border-dashed border-slate-600 hover:border-emerald-500 text-xs font-semibold text-slate-300 hover:text-emerald-300 cursor-pointer transition">
            {uploading
              ? lang === "bg"
                ? "Обработка на файл..."
                : "Processing OCDS JSON..."
              : lang === "bg"
              ? "📁 Избери OCDS .json файл"
              : "📁 Choose CAIS EOP OCDS .json file"}
            <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        {statusMsg && (
          <div className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded-lg p-3">
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
}
