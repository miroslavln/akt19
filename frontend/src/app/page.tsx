import fs from "node:fs/promises";
import path from "node:path";
import { preload } from "react-dom";
import Dashboard, { InitialData } from "@/components/Dashboard";
import { computeOblastStats, computeOverview, DATA_VERSION, dataUrl, hydrateIndex, RawIndex, sortRows } from "@/lib/data";

/**
 * Server component, rendered once at build time (static export).
 * It reads the weekly data file, pre-computes the first screen (headline, KPIs, map, top contracts)
 * and bakes it into the HTML, so visitors see real numbers before any JavaScript runs.
 * The full index then loads in the background to power filtering.
 */
async function readInitial(): Promise<InitialData | null> {
  try {
    const file = path.join(process.cwd(), "public", "data", "index.json");
    const raw = JSON.parse(await fs.readFile(file, "utf8")) as RawIndex;
    const idx = hydrateIndex(raw);
    return {
      generated_at: idx.generated_at,
      demo: idx.demo,
      window: idx.window,
      total: idx.projects.length,
      overview: computeOverview(idx.projects),
      oblastStats: computeOblastStats(idx.projects, idx.oblasts),
      topRows: sortRows(idx.projects, "risk_desc").slice(0, 40),
    };
  } catch {
    return null;
  }
}

export default async function Page() {
  const initial = await readInitial();
  const ver = initial?.generated_at || DATA_VERSION;
  preload(`${dataUrl("index.json")}?v=${encodeURIComponent(ver)}`, { as: "fetch", crossOrigin: "anonymous" });
  return <Dashboard initial={initial} />;
}
