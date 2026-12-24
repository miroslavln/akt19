import fs from "node:fs/promises";
import path from "node:path";
import { preload } from "react-dom";
import Dashboard, { InitialData } from "@/components/Dashboard";
import { computeOblastStats, computeOverview, dataUrl, hydrateIndex, RawIndex, sortRows } from "@/lib/data";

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
  // Start downloading the full index in parallel with the JS bundle.
  preload(dataUrl("index.json"), { as: "fetch", crossOrigin: "anonymous" });
  const initial = await readInitial();
  return <Dashboard initial={initial} />;
}
