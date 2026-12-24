import { CurrencyMode, Lang } from "./types";

export const BGN_PER_EUR = 1.95583;

export function formatMoney(eur: number | null | undefined, currency: CurrencyMode, compact = false): string {
  if (eur == null || Number.isNaN(eur)) return "—";
  const val = currency === "BGN" ? eur * BGN_PER_EUR : eur;
  const symbol = currency === "BGN" ? "лв." : "€";

  if (compact) {
    if (val >= 1_000_000) {
      const m = (val / 1_000_000).toFixed(2);
      return currency === "BGN" ? `${m} млн. лв.` : `€${m}M`;
    }
    if (val >= 1_000) {
      const k = Math.round(val / 1_000);
      return currency === "BGN" ? `${k} хил. лв.` : `€${k}k`;
    }
  }

  const formatted = new Intl.NumberFormat("bg-BG", {
    maximumFractionDigits: val < 100 && val > 0 ? 2 : 0,
  }).format(val < 100 && val > 0 ? Number(val.toFixed(2)) : Math.round(val));

  return currency === "BGN" ? `${formatted} ${symbol}` : `${symbol}${formatted}`;
}

export const LABELS = {
  bg: {
    appTitle: "БГ Обществен Страж",
    appSubtitle: "Мониторинг на обществените поръчки, КСС одит на строителни цени и граждански GPS контрол на място",
    syncBtn: "Данни / Синхронизация",
    totalMonitored: "Общ наблюдаван ресурс",
    flaggedSpend: "Средства под висок риск",
    kssOverchargeCard: "Засечена надценка в КСС",
    citizenGroundTruthCard: "Граждански GPS проверки",
    singleBidderRate: "Дял с 1 кандидат",
    avgRiskScore: "Среден риск индекс",
    projectsWord: "проекта",
    flaggedWord: "съмнителни",
    allLevels: "Всички нива",
    national: "Държавно ниво",
    provincial: "Областно / Регионално",
    municipal: "Общинско ниво",
    mapTitle: "Карта на България по области и точни GPS обекти",
    mapModeRisk: "Риск индекс",
    mapModeSpend: "Обем средства",
    gpsPinsToggle: "📍 GPS Пинове",
    clearOblast: "Изчисти област",
    govBreakdownTitle: "Разпределение на парите по ниво на управление",
    topRedFlagsTitle: "Най-чести червени флази и КСС/теренни сигнали",
    topAuthoritiesTitle: "Възложители с най-висока концентрация на риск",
    explorerTitle: "Регистър на поръчките · Одит на КСС · Теренни Снимки",
    searchPlaceholder: "Търси по обект, община, министерство, фирма изпълнител...",
    allCategories: "Всички категории СМР",
    allRisks: "Всички нива на риск",
    flaggedOnly: "Само рискови (40+ т.)",
    critical: "Критичен риск",
    high: "Висок риск",
    medium: "Среден риск",
    low: "Нисък риск",
    sortByRisk: "Сортиране: Най-висок риск",
    sortByOvercharge: "Сортиране: Най-голяма КСС надценка",
    sortByValue: "Сортиране: Най-голяма сума",
    sortByDate: "Сортиране: Най-нови",
    doesItMakeSense: "Има ли икономически смисъл?",
    verdict_suspicious_pricing: "Завишена единична цена",
    verdict_opaque_scope: "Неясен обем / скрита КСС",
    verdict_low_competition: "Липса на конкуренция",
    verdict_reasonable: "В рамките на нормата",
    cat_road_infrastructure: "Пътища и улична мрежа",
    cat_water_sewage: "ВиК и канализация",
    cat_buildings_schools: "Сгради, училища и саниране",
    cat_parks_urban: "Паркове и градска среда",
    cat_energy_grid: "Енергийна инфраструктура",
    cat_other_construction: "Друго строителство (СМР)",
    buyer: "Възложител",
    winner: "Изпълнител",
    pendingWinner: "В процес на избор / Непосочен",
    bids: "оферти",
    singleBid: "1 оферта",
    inspectBtn: "КСС & Одит",
  },
  en: {
    appTitle: "BG Public Works Watch",
    appSubtitle: "Bulgarian Public Works Tracker · Bill-of-Quantities (КСС) Price Auditor · Citizen GPS Photo Verification",
    syncBtn: "Live Sync / OCDS Import",
    totalMonitored: "Total Monitored Allocation",
    flaggedSpend: "High-Risk Flagged Spend",
    kssOverchargeCard: "Detected BoQ (КСС) Overcharge",
    citizenGroundTruthCard: "Citizen GPS Field Reports",
    singleBidderRate: "Single-Bidder Rate",
    avgRiskScore: "Average Risk Score",
    projectsWord: "projects",
    flaggedWord: "flagged",
    allLevels: "All Levels",
    national: "National / Ministries",
    provincial: "Provincial / Regional",
    municipal: "Municipal / Local",
    mapTitle: "Bulgaria 28-Oblast Map & Exact GPS Project Pins",
    mapModeRisk: "Fraud Risk",
    mapModeSpend: "Spending",
    gpsPinsToggle: "📍 GPS Pins",
    clearOblast: "Clear Oblast",
    govBreakdownTitle: "Allocation & Fraud Exposure by Governance Tier",
    topRedFlagsTitle: "Most Frequent Fraud, BoQ & Ground-Truth Flags",
    topAuthoritiesTitle: "Contracting Authorities with Highest Risk Concentration",
    explorerTitle: "Public Works Explorer · BoQ (КСС) Line Audit · Citizen Photos",
    searchPlaceholder: "Search project, municipality, agency, contractor...",
    allCategories: "All Public Works Sectors",
    allRisks: "All Risk Levels",
    flaggedOnly: "Flagged Only (Score 40+)",
    critical: "Critical Risk",
    high: "High Risk",
    medium: "Medium Risk",
    low: "Low Risk",
    sortByRisk: "Sort: Highest Fraud Risk",
    sortByOvercharge: "Sort: Highest BoQ Overcharge",
    sortByValue: "Sort: Largest Budget",
    sortByDate: "Sort: Most Recent",
    doesItMakeSense: "Does the money make sense?",
    verdict_suspicious_pricing: "Overpriced Unit Cost",
    verdict_opaque_scope: "Opaque Scope / Hidden BoQ",
    verdict_low_competition: "Suppressed Competition",
    verdict_reasonable: "Reasonable / Within Norms",
    cat_road_infrastructure: "Roads, Streets & Bridges",
    cat_water_sewage: "Water Mains & Sewerage",
    cat_buildings_schools: "Public Buildings & Schools",
    cat_parks_urban: "Parks & Urban Spaces",
    cat_energy_grid: "Energy & Power Grid",
    cat_other_construction: "Other Civil Works",
    buyer: "Authority",
    winner: "Contractor",
    pendingWinner: "Pending Award / Unlisted",
    bids: "bids",
    singleBid: "1 bid",
    inspectBtn: "BoQ & Audit",
  },
} as const;

export function getCategoryLabel(cat: string, lang: Lang): string {
  const key = `cat_${cat}` as keyof typeof LABELS.bg;
  return LABELS[lang][key] || cat;
}

export function getGovernanceLabel(level: string, lang: Lang): string {
  if (level === "national") return LABELS[lang].national;
  if (level === "provincial") return LABELS[lang].provincial;
  return LABELS[lang].municipal;
}

export function getVerdictLabel(verdict: string, lang: Lang): string {
  const key = `verdict_${verdict}` as keyof typeof LABELS.bg;
  return LABELS[lang][key] || verdict;
}
