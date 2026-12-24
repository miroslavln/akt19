import { CurrencyMode, Lang } from "./types";

export const BGN_PER_EUR = 1.95583;

export function formatMoney(eur: number | null | undefined, currency: CurrencyMode, compact = false): string {
  if (eur == null || Number.isNaN(eur)) return "—";
  const val = currency === "BGN" ? eur * BGN_PER_EUR : eur;
  const symbol = currency === "BGN" ? "лв." : "€";

  if (compact) {
    if (val >= 1_000_000_000) {
      const b = (val / 1_000_000_000).toFixed(2);
      return currency === "BGN" ? `${b} млрд. лв.` : `€${b}B`;
    }
    if (val >= 1_000_000) {
      const m = (val / 1_000_000).toFixed(2);
      return currency === "BGN" ? `${m} млн. лв.` : `€${m}M`;
    }
    if (val >= 1_000) {
      const k = Math.round(val / 1_000);
      return currency === "BGN" ? `${k} хил. лв.` : `€${k}k`;
    }
  }

  const small = val < 100 && val > 0;
  const formatted = new Intl.NumberFormat("bg-BG", {
    maximumFractionDigits: small ? 2 : 0,
    minimumFractionDigits: small ? 2 : 0,
  }).format(small ? val : Math.round(val));

  return currency === "BGN" ? `${formatted} ${symbol}` : `${symbol}${formatted}`;
}

/** Splits a monetary value into a headline figure and its unit, for large editorial numbers. */
export function moneyParts(
  eur: number | null | undefined,
  currency: CurrencyMode,
  lang: Lang
): { value: string; unit: string } {
  if (eur == null || Number.isNaN(eur)) return { value: "—", unit: "" };
  const val = currency === "BGN" ? eur * BGN_PER_EUR : eur;
  const cur = currency === "BGN" ? (lang === "bg" ? "лв." : "BGN") : "€";
  if (val >= 1_000_000_000) {
    return {
      value: (val / 1_000_000_000).toFixed(2).replace(".", lang === "bg" ? "," : "."),
      unit: lang === "bg" ? `млрд. ${cur}` : `B ${cur}`,
    };
  }
  if (val >= 1_000_000) {
    return {
      value: (val / 1_000_000).toFixed(1).replace(".", lang === "bg" ? "," : "."),
      unit: lang === "bg" ? `млн. ${cur}` : `M ${cur}`,
    };
  }
  if (val >= 1_000) {
    return {
      value: Math.round(val / 1_000).toString(),
      unit: lang === "bg" ? `хил. ${cur}` : `k ${cur}`,
    };
  }
  return { value: Math.round(val).toString(), unit: cur };
}

export function formatNumber(n: number, lang: Lang, digits = 0): string {
  return new Intl.NumberFormat(lang === "bg" ? "bg-BG" : "en-GB", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(n);
}

export const LABELS = {
  bg: {
    appTitle: "Акт 19",
    appTagline: "Обществени поръчки за строителство · България",
    syncBtn: "Данни",
    overview: "Обзор",
    headlineA: "публични средства за строителство са под наблюдение.",
    headlineB: "от тях носят поне един сигнал за риск.",
    methodology:
      "Поръчките се извличат всяка седмица от ЦАИС ЕОП (чрез TED) и се оценяват по индикатори за конкуренция, процедура и единични цени. Резултатът е индекс на риска от 0 до 100 — сигнал за проверка, не доказателство за нарушение.",
    totalMonitored: "Наблюдаван ресурс",
    flaggedSpend: "Под висок риск",
    kssOverchargeCard: "Надценка по КСС",
    criticalCount: "Критичен риск",
    singleBidderRate: "С един кандидат",
    avgRiskScore: "Среден индекс",
    projectsWord: "поръчки",
    flaggedWord: "рискови",
    allLevels: "Всички нива",
    national: "Държавно",
    provincial: "Областно",
    municipal: "Общинско",
    nationalLong: "Държавно ниво",
    provincialLong: "Областно ниво",
    municipalLong: "Общинско ниво",
    lensKss: "С одит по КСС",
    resetFilters: "Изчисти филтрите",
    mapTitle: "География на риска",
    mapSubtitle: "28 области (NUTS-3) и точни местоположения на обектите",
    mapModeRisk: "Риск",
    mapModeSpend: "Обем",
    gpsPinsToggle: "Обекти",
    clearOblast: "Цялата страна",
    govBreakdownTitle: "По ниво на управление",
    govBreakdownNote: "Дял на средствата под висок риск",
    topRedFlagsTitle: "Най-чести сигнали",
    topRedFlagsNote: "Брой поръчки по индикатор",
    topAuthoritiesTitle: "Възложители с най-висока концентрация на риск",
    explorerTitle: "Регистър на поръчките",
    searchPlaceholder: "Търсене по обект, община, възложител или изпълнител",
    allCategories: "Всички категории",
    allRisks: "Всички нива на риск",
    flaggedOnly: "Само рискови (40+)",
    critical: "Критичен",
    high: "Висок",
    medium: "Среден",
    low: "Нисък",
    noData: "Няма данни",
    sortByRisk: "Най-висок риск",
    sortByOvercharge: "Най-голяма надценка",
    sortByValue: "Най-голяма стойност",
    sortByDate: "Най-нови",
    doesItMakeSense: "Има ли икономически смисъл?",
    verdict_suspicious_pricing: "Завишена единична цена",
    verdict_opaque_scope: "Неясен обем",
    verdict_low_competition: "Слаба конкуренция",
    verdict_reasonable: "В нормата",
    cat_road_infrastructure: "Пътища и улици",
    cat_water_sewage: "ВиК",
    cat_buildings_schools: "Сгради и училища",
    cat_parks_urban: "Паркове и градска среда",
    cat_energy_grid: "Енергийна мрежа",
    cat_other_construction: "Друго строителство",
    buyer: "Възложител",
    winner: "Изпълнител",
    pendingWinner: "Не е определен",
    bids: "оферти",
    singleBid: "1 оферта",
    colRisk: "Риск",
    colProject: "Поръчка",
    colValue: "Стойност",
    colEvidence: "Доказателства",
    sources: "Източници: ЦАИС ЕОП (app.eop.bg) чрез TED eForms · Eurostat GISCO NUTS-3",
  },
  en: {
    appTitle: "Akt 19",
    appTagline: "Public works procurement · Bulgaria",
    syncBtn: "Data",
    overview: "Overview",
    headlineA: "of public construction spending is being monitored.",
    headlineB: "of it carries at least one risk signal.",
    methodology:
      "Contracts are pulled weekly from CAIS EOP (via TED) and scored on indicators for competition, procedure and unit prices. The result is a 0–100 risk index — a prompt for scrutiny, not proof of wrongdoing.",
    totalMonitored: "Monitored spend",
    flaggedSpend: "High-risk spend",
    kssOverchargeCard: "BoQ overcharge",
    criticalCount: "Critical risk",
    singleBidderRate: "Single-bidder",
    avgRiskScore: "Average index",
    projectsWord: "contracts",
    flaggedWord: "flagged",
    allLevels: "All levels",
    national: "National",
    provincial: "Provincial",
    municipal: "Municipal",
    nationalLong: "National level",
    provincialLong: "Provincial level",
    municipalLong: "Municipal level",
    lensKss: "BoQ audited",
    resetFilters: "Clear filters",
    mapTitle: "Geography of risk",
    mapSubtitle: "28 provinces (NUTS-3) and exact project locations",
    mapModeRisk: "Risk",
    mapModeSpend: "Spend",
    gpsPinsToggle: "Sites",
    clearOblast: "Whole country",
    govBreakdownTitle: "By level of government",
    govBreakdownNote: "Share of spend under high risk",
    topRedFlagsTitle: "Most frequent signals",
    topRedFlagsNote: "Contracts per indicator",
    topAuthoritiesTitle: "Authorities with the highest risk concentration",
    explorerTitle: "Contract register",
    searchPlaceholder: "Search project, municipality, authority or contractor",
    allCategories: "All categories",
    allRisks: "All risk levels",
    flaggedOnly: "Flagged only (40+)",
    critical: "Critical",
    high: "High",
    medium: "Medium",
    low: "Low",
    noData: "No data",
    sortByRisk: "Highest risk",
    sortByOvercharge: "Largest overcharge",
    sortByValue: "Largest value",
    sortByDate: "Most recent",
    doesItMakeSense: "Does the money make sense?",
    verdict_suspicious_pricing: "Inflated unit cost",
    verdict_opaque_scope: "Opaque scope",
    verdict_low_competition: "Weak competition",
    verdict_reasonable: "Within norms",
    cat_road_infrastructure: "Roads & streets",
    cat_water_sewage: "Water & sewage",
    cat_buildings_schools: "Buildings & schools",
    cat_parks_urban: "Parks & public space",
    cat_energy_grid: "Energy grid",
    cat_other_construction: "Other construction",
    buyer: "Authority",
    winner: "Contractor",
    pendingWinner: "Not yet awarded",
    bids: "bids",
    singleBid: "1 bid",
    colRisk: "Risk",
    colProject: "Contract",
    colValue: "Value",
    colEvidence: "Evidence",
    sources: "Sources: CAIS EOP (app.eop.bg) via TED eForms · Eurostat GISCO NUTS-3",
  },
} as const;

export function getCategoryLabel(cat: string, lang: Lang): string {
  const key = `cat_${cat}` as keyof typeof LABELS.bg;
  return LABELS[lang][key] || cat;
}

export function getGovernanceLabel(level: string, lang: Lang, long = false): string {
  const t = LABELS[lang];
  if (level === "national") return long ? t.nationalLong : t.national;
  if (level === "provincial") return long ? t.provincialLong : t.provincial;
  return long ? t.municipalLong : t.municipal;
}

export function getVerdictLabel(verdict: string, lang: Lang): string {
  const key = `verdict_${verdict}` as keyof typeof LABELS.bg;
  return LABELS[lang][key] || verdict;
}

export function getRiskLabel(level: string, lang: Lang): string {
  const t = LABELS[lang];
  if (level === "critical") return t.critical;
  if (level === "high") return t.high;
  if (level === "medium") return t.medium;
  return t.low;
}
