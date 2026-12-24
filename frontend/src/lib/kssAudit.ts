/**
 * In-browser Bill of Quantities (КСС) audit.
 * Parses a user's CSV / XLSX / JSON file locally and benchmarks each line
 * against the Bulgarian market price catalogue. Nothing is uploaded.
 */
import { KssCatalogEntry, KssLineItem, KssSummary } from "./types";

const BGN_PER_EUR = 1.95583;

interface RawRow {
  item_name_bg: string;
  item_name_en?: string | null;
  unit: string;
  quantity: unknown;
  unit_price: unknown;
}

export function toNumber(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v)
    .replace(/[\s\u00a0]/g, "")
    .replace(/лв\.?|€|EUR|BGN/gi, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/,/g, "");
  else if (s.includes(",")) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function matchCatalog(name: string, unit: string, catalog: KssCatalogEntry[]): KssCatalogEntry | null {
  const low = name.toLowerCase();
  const u = unit.toLowerCase().trim();
  let best: KssCatalogEntry | null = null;
  let bestLen = 0;
  for (const e of catalog) {
    for (const kw of e.keywords) {
      if (low.includes(kw) && kw.length > bestLen) {
        best = e;
        bestLen = kw.length;
      }
    }
  }
  if (best) return best;
  const by = (code: string) => catalog.find((e) => e.code === code) || null;
  if (low.includes("бордюр")) return by(low.includes("градин") || low.includes("парк") ? "CURB_GARDEN_M" : "CURB_ROAD_M");
  if (low.includes("асфалт")) return by(u.includes("м2") || u.includes("кв") ? "ASPHALT_RESURFACE_M2" : "ASPHALT_DENSE_TON");
  if (low.includes("пейк")) return by("PARK_BENCH_UNIT");
  if (low.includes("дограма")) return by("PVC_WINDOWS_M2");
  if (low.includes("топлоизолац")) return by("EPS_INSULATION_M2");
  return null;
}

/** Detect header columns and extract rows from a tabular sheet (CSV or Excel). */
function rowsFromTable(table: string[][]): { rows: RawRow[]; currency: "EUR" | "BGN" } {
  const head = table.slice(0, 5).map((r) => r.join(" ")).join(" ").toLowerCase();
  const currency = head.includes("лв") || head.includes("bgn") ? "BGN" : "EUR";

  let nameCol = 1, unitCol = 2, qtyCol = 3, priceCol = 4, start = 0;
  for (let i = 0; i < Math.min(10, table.length); i++) {
    const low = table[i].map((c) => c.toLowerCase());
    if (low.some((c) => /наименование|описание|позиция|item|смр/.test(c))) {
      start = i + 1;
      low.forEach((c, ci) => {
        if (/наименование|описание|смр|item|вид/.test(c)) nameCol = ci;
        else if (/мярка|ед\.|м\.ед|unit(?!_price)/.test(c) && !/цена/.test(c)) unitCol = ci;
        else if (/количество|кол\.|обем|qty|quantity/.test(c)) qtyCol = ci;
        else if (/ед\.?\s?цена|единична|unit_price|цена/.test(c)) priceCol = ci;
      });
      break;
    }
  }

  const rows: RawRow[] = [];
  for (const r of table.slice(start)) {
    let name: string, unit: string, qty: string, price: string;
    if (r.length > Math.max(nameCol, unitCol, qtyCol, priceCol)) {
      [name, unit, qty, price] = [r[nameCol], r[unitCol], r[qtyCol], r[priceCol]];
    } else if (r.length === 4) {
      [name, unit, qty, price] = r;
    } else continue;
    if ((name || "").trim().length >= 4 && toNumber(qty) && toNumber(price)) {
      rows.push({ item_name_bg: name.trim(), unit: (unit || "бр.").trim(), quantity: qty, unit_price: price });
    }
  }
  return { rows, currency };
}

function parseCsv(text: string): string[][] {
  const delim = (text.match(/;/g) || []).length > (text.match(/,/g) || []).length ? ";" : ",";
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c)) out.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c)) out.push(row);
  return out;
}

export async function parseKssFile(file: File): Promise<{ rows: RawRow[]; currency: "EUR" | "BGN" }> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".json")) {
    const data = JSON.parse(await file.text());
    const items = Array.isArray(data) ? data : data.items || [];
    return { rows: items, currency: (data.currency || "EUR").toUpperCase() === "BGN" ? "BGN" : "EUR" };
  }
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    const sheet = await readSheet(file);
    const table = (sheet as unknown as unknown[][]).map((r) => r.map((c) => (c == null ? "" : String(c))));
    return rowsFromTable(table);
  }
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    return rowsFromTable(parseCsv((await file.text()).replace(/^\uFEFF/, "")));
  }
  throw new Error("Unsupported file type. Use .xlsx, .csv or .json (convert .xls / .pdf first).");
}

export function auditKss(rows: RawRow[], currency: "EUR" | "BGN", catalog: KssCatalogEntry[]): KssSummary {
  const items: KssLineItem[] = [];
  rows.forEach((r, idx) => {
    const qty = toNumber(r.quantity) || 0;
    const price = toNumber(r.unit_price) || 0;
    if (!r.item_name_bg || qty <= 0 || price <= 0) return;
    const unitEur = Math.round((currency === "BGN" ? price / BGN_PER_EUR : price) * 100) / 100;
    const cat = matchCatalog(r.item_name_bg, r.unit, catalog);
    const item: KssLineItem = {
      id: idx + 1,
      line_no: idx + 1,
      item_name_bg: r.item_name_bg,
      item_name_en: r.item_name_en ?? null,
      unit: r.unit,
      quantity: qty,
      unit_price_eur: unitEur,
      total_price_eur: Math.round(qty * unitEur * 100) / 100,
      estimated_overcharge_eur: 0,
      status: "unmatched",
    };
    if (cat) {
      const ratio = Math.round((unitEur / cat.max_eur) * 100) / 100;
      Object.assign(item, {
        matched_catalog_code: cat.code,
        catalog_label_bg: cat.label_bg,
        catalog_label_en: cat.label_en,
        market_min_eur: cat.min_eur,
        market_max_eur: cat.max_eur,
        ratio_to_market_max: ratio,
      });
      if (ratio > 1.2) {
        item.status = ratio >= 1.8 ? "extreme_overprice" : "overpriced";
        item.estimated_overcharge_eur = Math.round((unitEur - cat.max_eur) * qty * 100) / 100;
      } else item.status = "within_market";
    }
    items.push(item);
  });

  const total = items.reduce((a, i) => a + i.total_price_eur, 0);
  const over = items.reduce((a, i) => a + i.estimated_overcharge_eur, 0);
  return {
    kss_source: "local_upload",
    items_count: items.length,
    flagged_items_count: items.filter((i) => i.status === "overpriced" || i.status === "extreme_overprice").length,
    total_kss_eur: Math.round(total * 100) / 100,
    total_overcharge_eur: Math.round(over * 100) / 100,
    overcharge_pct: total > 0 ? Math.round((over / total) * 1000) / 10 : 0,
    items,
  };
}

export function kssTemplateCsv(): string {
  return (
    "\uFEFF№,Наименование на СМР,Мярка,Количество,Ед. цена (EUR)\n" +
    "1,Плътен асфалтобетон за износващ пласт,т,1250,285.00\n" +
    "2,Доставка и монтаж на бетонови пътни бордюри 18/35,л.м.,1800,88.00\n" +
    "3,Вибропресовани тротоарни плочи,кв.м,2200,74.00\n" +
    "4,Доставка и монтаж на паркова пейка с облегалка,бр.,24,1150.00\n"
  );
}
