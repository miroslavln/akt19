/** Colour tokens mirrored from globals.css for use inside SVG and inline styles. */
export const C = {
  paper: "#f5f4f0",
  surface: "#ffffff",
  sunk: "#efede7",
  ink: "#141414",
  ink2: "#3b3a37",
  muted: "#6f6d67",
  faint: "#a19e96",
  rule: "#e2dfd7",
  ruleStrong: "#c9c5ba",
  accent: "#cf3a1d",
  accentSoft: "#f8e6e0",
  ok: "#2e6a4e",
  okSoft: "#e3eee7",
  warn: "#a86d12",
  warnSoft: "#f5ead6",
};

export const RISK_SCALE = ["#ebe8e1", "#ddd5c6", "#e8b086", "#d8673d", "#a92b17"] as const;
export const SPEND_SCALE = ["#dfe4ea", "#aebdd0", "#6e8bb0", "#34598a", "#142f55"] as const;

/** Colour for a 0–100 risk score. */
export function riskColor(score: number | null | undefined): string {
  if (score == null) return RISK_SCALE[0];
  if (score >= 65) return RISK_SCALE[4];
  if (score >= 40) return RISK_SCALE[3];
  if (score >= 20) return RISK_SCALE[2];
  return RISK_SCALE[1];
}

/** Text colour that stays legible for a given risk score. */
export function riskTextColor(score: number): string {
  if (score >= 65) return RISK_SCALE[4];
  if (score >= 40) return RISK_SCALE[3];
  if (score >= 20) return "#b87a3d";
  return C.muted;
}

export function severityColor(sev: string): string {
  if (sev === "critical") return RISK_SCALE[4];
  if (sev === "high") return RISK_SCALE[3];
  if (sev === "medium") return RISK_SCALE[2];
  return RISK_SCALE[1];
}
