"use client";

import React, { useState } from "react";
import { SectionHead } from "@/components/ui";
import { CaptureScatter, PriceCeilingChart } from "@/components/ForensicCharts";
import { formatMoney, formatNumber, getGovernanceLabel } from "@/lib/i18n";
import { C, riskTextColor, RISK_SCALE } from "@/lib/palette";
import { ForensicsData, Lang } from "@/lib/types";

type ForensicTab = "captured" | "groups" | "snipers" | "engineering" | "registry";

interface Props {
  forensics: ForensicsData | null;
  lang: Lang;
  onOpenContractId: (externalId: string) => void;
  onFilterSearch: (term: string) => void;
}

export function registryUrl(uic: string) {
  return `https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=${encodeURIComponent(uic)}`;
}

type PatternCopy = { title: string; what: string; why: string };

const COPY: Record<ForensicTab, Record<Lang, PatternCopy>> = {
  captured: {
    bg: {
      title: "Една фирма взима почти всичко",
      what: "Възложители с поне 3 договора за строителство (общо над €1,2 млн.), при които една и съща фирма — сама или като участник в обединение — е спечелила над 55% от парите.",
      why: "Когато една фирма печели почти всичко при даден възложител, конкуренцията често е отблъсната от начина, по който са написани търговете. Добър първи въпрос: кои други фирми са участвали и защо са отпаднали?",
    },
    en: {
      title: "One company takes almost everything",
      what: "Authorities with at least 3 construction contracts (over €1.2M in total) where the same company — alone or as a member of a joint venture — won more than 55% of the money.",
      why: "When one company wins nearly everything from an authority, rivals are often discouraged by how the tenders are written. A good first question: which other firms took part, and why did they drop out?",
    },
  },
  groups: {
    bg: {
      title: "Кой стои зад обединенията",
      what: "ДЗЗД е временно обединение на няколко фирми за една поръчка. Името му (напр. „Пътища 2023“) не показва кой стои зад него. Разкриваме участниците по ЕИК и сумираме всичко, което всяка фирма печели — сама и чрез обединения.",
      why: "Така се вижда реалният дял на една фирма, дори когато печели под различни имена. Кликнете върху фирма, за да видите собственици, управители и партньори от Търговския регистър.",
    },
    en: {
      title: "Who is behind joint ventures",
      what: "A ДЗЗД is a temporary partnership of several companies formed for a single contract. Its name (e.g. “Roads 2023”) hides who is behind it. We identify the members by company ID (ЕИК) and add up everything each firm wins — alone and through partnerships.",
      why: "This reveals a company's real market share even when it wins under different names. Click a company to see its owners, directors and partners from the Commercial Register.",
    },
  },
  snipers: {
    bg: {
      title: "Оферта точно на тавана",
      what: "Поръчки над €500 хил. с един-единствен кандидат, чиято цена е между 99,2% и 100% от максималната сума, определена от възложителя.",
      why: "При реална конкуренция офертите обикновено са осезаемо под максимума. Цена на няколко евро от тавана без съперник подсказва, че кандидатът е знаел, че няма да има конкуренция.",
    },
    en: {
      title: "Bid right at the price ceiling",
      what: "Contracts over €500k with a single bidder whose price is between 99.2% and 100% of the maximum the authority set.",
      why: "With real competition, bids usually land well below the maximum. A price a few euros under the ceiling with no rival suggests the bidder knew there would be no competition.",
    },
  },
  engineering: {
    bg: {
      title: "Проект и строеж в един договор",
      what: "Договори „инженеринг“, в които една фирма прави и проекта, и строежа — понякога и авторския надзор над собствената си работа. Показваме тези с един кандидат, цена близо до максимума или надзор от самия изпълнител.",
      why: "Цената се договаря, преди да има проект и количествена сметка (КСС). След това строителят сам определя количествата, за които ще му бъде платено — така е трудно да се провери дали парите отговарят на свършената работа.",
    },
    en: {
      title: "Design and build in one contract",
      what: "“Engineering” contracts in which one company produces both the design and the construction — sometimes also supervising its own work. We show those with a single bidder, a price near the maximum, or self-supervision.",
      why: "The price is agreed before any design or bill of quantities exists. The builder then decides the quantities it will be paid for, which makes it hard to check that the money matches the work done.",
    },
  },
  registry: {
    bg: {
      title: "Фирмата не пасва на поръчката",
      what: "Сверяваме спечелилите фирми с Търговския регистър и европейския регистър за ДДС (VIES): година на създаване, вписан капитал, размер и ДДС регистрация. Тук са и поръчките, възложени без конкурс, и договорите с много анекси.",
      why: "Фирма с капитал от €1 или микропредприятие, спечелило само многомилионен строеж, обикновено разчита изцяло на подизпълнители. Въпросът е кой реално изпълнява работата и защо е избрана точно тази фирма.",
    },
    en: {
      title: "The company doesn't fit the contract",
      what: "We check winning companies against the Bulgarian Commercial Register and the EU VAT register (VIES): founding year, registered capital, size and VAT status. This view also lists contracts awarded without a tender and contracts amended many times.",
      why: "A company with €1 of capital, or a micro-business winning a multi-million build alone, usually relies entirely on subcontractors. The question is who actually does the work and why this firm was chosen.",
    },
  },
};

function UicLink({ uic }: { uic?: string | null }) {
  if (!uic) return null;
  return (
    <a
      href={registryUrl(uic)}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="font-mono text-[11px] text-muted hover:text-accent underline underline-offset-4 whitespace-nowrap"
      title={`Търговски регистър · ЕИК ${uic}`}
    >
      ЕИК {uic} ↗
    </a>
  );
}

export default function ForensicInvestigations({ forensics, lang, onOpenContractId, onFilterSearch }: Props) {
  const [tab, setTab] = useState<ForensicTab>("captured");
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

  if (!forensics) return null;

  const bg = lang === "bg";
  const s = forensics.summary;

  const patterns: { id: ForensicTab; value: number; unit: string; caption: string; color?: string }[] = [
    {
      id: "captured",
      value: forensics.captured_authorities.length,
      unit: bg ? "възложители" : "authorities",
      caption: bg
        ? `при които една фирма е взела над 55% от парите · ${formatMoney(s.captured_eur, true)}`
        : `where one company took over 55% of the money · ${formatMoney(s.captured_eur, true)}`,
      color: RISK_SCALE[4],
    },
    {
      id: "groups",
      value: s.consortium_awards_count,
      unit: bg ? "договора" : "contracts",
      caption: bg
        ? `спечелени от обединения (ДЗЗД) за ${formatMoney(s.consortium_eur, true)} — показваме фирмите зад тях`
        : `won by joint ventures (ДЗЗД) worth ${formatMoney(s.consortium_eur, true)} — we show the firms behind them`,
    },
    {
      id: "snipers",
      value: s.ceiling_snipers_count,
      unit: bg ? "търга" : "tenders",
      caption: bg
        ? `с един кандидат на 99–100% от максималната цена · ${formatMoney(s.ceiling_snipers_eur, true)}`
        : `with one bidder at 99–100% of the maximum price · ${formatMoney(s.ceiling_snipers_eur, true)}`,
      color: C.accent,
    },
    {
      id: "engineering",
      value: s.engineering_loophole_count,
      unit: bg ? "договора" : "contracts",
      caption: bg
        ? `за проектиране и строителство в едно, с поне един рисков сигнал`
        : `combining design and construction, with at least one risk signal`,
    },
    {
      id: "registry",
      value: s.capacity_anomalies_count + s.direct_awards_count,
      unit: bg ? "случая" : "cases",
      caption: bg
        ? `${s.capacity_anomalies_count} фирми с несъответстващ профил · ${s.direct_awards_count} поръчки без конкурс`
        : `${s.capacity_anomalies_count} firms with a mismatched profile · ${s.direct_awards_count} awards without a tender`,
    },
  ];

  const shownNote: Record<ForensicTab, string> = bg
    ? {
        captured: `Показани всички ${forensics.captured_authorities.length} случая. Кликнете договор за пълния анализ.`,
        groups: `Показани ${forensics.unmasked_groups.length} фирми с най-голям обем от общо ${s.unmasked_firms_count.toLocaleString("bg-BG")}.`,
        snipers: `Показани ${forensics.ceiling_snipers.length} от ${s.ceiling_snipers_count} — първо най-близките до тавана. Кликнете ред за детайли.`,
        engineering: `Показани ${forensics.engineering_loophole.length} от ${s.engineering_loophole_count} — първо тези с един кандидат. Кликнете ред за детайли.`,
        registry: "Кликнете ред за пълния анализ на поръчката.",
      }
    : {
        captured: `All ${forensics.captured_authorities.length} cases shown. Click a contract for the full analysis.`,
        groups: `Showing the ${forensics.unmasked_groups.length} largest of ${s.unmasked_firms_count.toLocaleString("en-GB")} companies.`,
        snipers: `Showing ${forensics.ceiling_snipers.length} of ${s.ceiling_snipers_count} — closest to the ceiling first. Click a row for details.`,
        engineering: `Showing ${forensics.engineering_loophole.length} of ${s.engineering_loophole_count} — single-bidder first. Click a row for details.`,
        registry: "Click a row for the full contract analysis.",
      };

  const copy = COPY[tab][lang];
  const maxGroupEur = Math.max(1, ...forensics.unmasked_groups.map((g) => g.total_eur));

  return (
    <section id="forensics" className="py-12 border-b border-rule scroll-mt-16">
      <SectionHead
        eyebrow={`06 — ${bg ? "Разследвания" : "Investigations"}`}
        title={bg ? "Пет модела, които одиторите проверяват първо" : "Five patterns auditors check first"}
        note={
          bg
            ? "Автоматично претърсваме всички поръчки за пет повтарящи се модела, които често съпътстват слаба конкуренция. Изберете модел, за да видите конкретните случаи."
            : "We automatically scan every contract for five recurring patterns that often come with weak competition. Pick a pattern to see the specific cases."
        }
      />

      {/* ── Pattern selector: each card is one question ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-px bg-rule border border-rule mb-8">
        {patterns.map((p, i) => {
          const active = tab === p.id;
          return (
            <button
              key={p.id}
              onClick={() => setTab(p.id)}
              aria-pressed={active}
              className={`relative text-left px-5 py-5 transition-colors ${active ? "bg-surface" : "bg-paper hover:bg-surface"} ${
                i === patterns.length - 1 ? "sm:col-span-2 lg:col-span-1" : ""
              }`}
            >
              <span className={`absolute left-0 right-0 top-0 h-[2px] ${active ? "bg-ink" : "bg-transparent"}`} />
              <div className="flex items-baseline gap-2">
                <span className="tnum text-[11px] text-faint">{i + 1}</span>
                <span className={`text-[13px] leading-snug ${active ? "font-medium text-ink" : "text-ink-2"}`}>
                  {COPY[p.id][lang].title}
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span
                  className="text-[28px] leading-none font-light tracking-[-0.02em] tnum"
                  style={{ color: p.color ?? C.ink }}
                >
                  {p.value.toLocaleString("bg-BG")}
                </span>
                <span className="text-[12px] text-muted">{p.unit}</span>
              </div>
              <div className="text-[11.5px] text-muted mt-2 leading-snug">{p.caption}</div>
            </button>
          );
        })}
      </div>

      {/* ── Plain-language explainer for the selected pattern ── */}
      <div className="grid grid-cols-12 gap-x-10 gap-y-4 mb-6 pb-6 border-b border-ink">
        <div className="col-span-12 md:col-span-6">
          <div className="eyebrow mb-1.5">{bg ? "Какво търсим" : "What we look for"}</div>
          <p className="text-[13.5px] leading-relaxed text-ink">{copy.what}</p>
        </div>
        <div className="col-span-12 md:col-span-6">
          <div className="eyebrow mb-1.5">{bg ? "Защо е важно" : "Why it matters"}</div>
          <p className="text-[13.5px] leading-relaxed text-ink-2">{copy.why}</p>
        </div>
        <div className="col-span-12 text-[11.5px] text-muted">{shownNote[tab]}</div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          TAB 1: CAPTURED AUTHORITIES
         ══════════════════════════════════════════════════════════════════ */}
      {tab === "captured" && (
        <div>
          {forensics.authority_scatter && forensics.authority_scatter.length > 0 && (
            <CaptureScatter rows={forensics.authority_scatter} lang={lang} onPick={onFilterSearch} />
          )}
          <div className="divide-y divide-rule border-y border-rule">
            {forensics.captured_authorities.map((item, idx) => (
              <div key={item.buyer_name} className="py-5 grid grid-cols-12 gap-x-8 gap-y-3 items-start">
                <div className="col-span-12 lg:col-span-5">
                  <div className="eyebrow flex flex-wrap items-center gap-x-2">
                    <span className="tnum text-muted">{String(idx + 1).padStart(2, "0")}</span>
                    <span className="text-faint">/</span>
                    <span>{getGovernanceLabel(item.governance_level, lang)}</span>
                    <span className="text-faint">/</span>
                    <span>{bg ? item.oblast_bg : item.oblast_en}</span>
                    {item.official_bg && (
                      <>
                        <span className="text-faint">/</span>
                        <span>
                          {item.official_role === "pm" ? (bg ? "МС: " : "PM: ") : bg ? "Кмет: " : "Mayor: "}
                          {bg ? item.official_bg : item.official_en}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-baseline justify-between gap-3">
                    <button
                      onClick={() => onFilterSearch(item.buyer_name)}
                      className="text-left text-[15px] font-medium text-ink hover:underline underline-offset-4"
                    >
                      {item.buyer_name}
                    </button>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
                    <span className="text-faint">→</span>
                    <button
                      onClick={() => onFilterSearch(item.dominant_contractor)}
                      className="font-medium text-ink-2 hover:text-ink hover:underline underline-offset-4 text-left"
                    >
                      {item.dominant_contractor}
                    </button>
                    <UicLink uic={item.dominant_uic} />
                  </div>
                </div>

                <div className="col-span-12 sm:col-span-6 lg:col-span-3">
                  <div className="flex items-baseline justify-between text-[13px]">
                    <span className="font-medium tnum" style={{ color: item.share_pct >= 75 ? RISK_SCALE[4] : RISK_SCALE[3] }}>
                      {formatNumber(item.share_pct, lang, 1)}% {bg ? "дял" : "share"}
                    </span>
                    <span className="tnum text-[12.5px]">
                      {formatMoney(item.contractor_eur, true)}{" "}
                      <span className="text-faint">/ {formatMoney(item.authority_total_eur, true)}</span>
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 bg-sunk w-full">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.min(100, item.share_pct)}%`,
                        background: item.share_pct >= 75 ? RISK_SCALE[4] : RISK_SCALE[3],
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11.5px] text-muted tnum">
                    <span>
                      {item.contractor_awards}/{item.total_authority_awards} {bg ? "договора" : "awards"}
                    </span>
                    {item.single_bid_awards > 0 && (
                      <span style={{ color: C.accent }}>
                        {item.single_bid_awards} {bg ? "с 1 оферта" : "single-bid"}
                      </span>
                    )}
                    {item.via_consortium_count > 0 && (
                      <span>
                        {item.via_consortium_count} {bg ? "чрез ДЗЗД" : "via ДЗЗД"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="col-span-12 sm:col-span-6 lg:col-span-4 space-y-1.5">
                  <div className="eyebrow">{bg ? "Водещи договори (клик за одит)" : "Top contracts (click to inspect)"}</div>
                  {item.sample_contracts.map((c) => (
                    <button
                      key={c.external_id}
                      onClick={() => onOpenContractId(c.external_id)}
                      className="w-full text-left flex items-baseline justify-between gap-3 text-[12px] py-0.5 group"
                    >
                      <span className="truncate text-ink-2 group-hover:text-ink group-hover:underline underline-offset-4">
                        {c.via_dzzd && <span className="font-mono text-[10.5px] text-muted mr-1.5">[ДЗЗД]</span>}
                        {c.title_bg}
                      </span>
                      <span className="tnum text-ink shrink-0">{formatMoney(c.value_eur, true)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 2: UNMASKED CONSORTIUMS & CORPORATE GROUPS
         ══════════════════════════════════════════════════════════════════ */}
      {tab === "groups" && (
        <div>
          <div className="flex flex-wrap items-center justify-end gap-4 mb-4">
            <div className="flex items-center gap-4 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 inline-block" style={{ background: "#142f55" }} />
                {bg ? "Директно спечелени" : "Direct awards"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 inline-block" style={{ background: C.accent }} />
                {bg ? "Спечелени чрез ДЗЗД" : "Won via ДЗЗД consortium"}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] min-w-[820px]">
              <thead>
                <tr className="border-b border-ink">
                  <th className="eyebrow text-left font-medium py-2 w-8">#</th>
                  <th className="eyebrow text-left font-medium py-2">{bg ? "Дружество и профил в ТР" : "Company & registry profile"}</th>
                  <th className="eyebrow text-left font-medium py-2 pl-4">{bg ? "Договори (Директно / ДЗЗД)" : "Awards (Direct / ДЗЗД)"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4">{bg ? "1 оферта" : "Single-bid"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4">{bg ? "Общ обем" : "Unmasked spend"}</th>
                  <th className="eyebrow text-left font-medium py-2 pl-6 w-52">{bg ? "Сама / чрез ДЗЗД" : "Alone / via ДЗЗД"}</th>
                </tr>
              </thead>
              <tbody>
                {forensics.unmasked_groups.map((g, idx) => {
                  const key = g.uic || g.name;
                  const open = expandedGroup === key;
                  const barW = Math.max(3, (g.total_eur / maxGroupEur) * 100);
                  const dzzdPct = g.total_eur > 0 ? (g.consortium_eur / g.total_eur) * 100 : 0;
                  return (
                    <React.Fragment key={key}>
                      <tr
                        onClick={() => setExpandedGroup(open ? null : key)}
                        className={`border-b border-rule cursor-pointer transition-colors ${
                          open ? "bg-surface" : "hover:bg-surface"
                        }`}
                      >
                        <td className="py-3.5 text-muted tnum align-top">{String(idx + 1).padStart(2, "0")}</td>
                        <td className="py-3.5 pr-4 align-top">
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                            <span className="font-medium text-[13.5px] text-ink">{g.name}</span>
                            <UicLink uic={g.uic} />
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-muted tnum">
                            {g.seat_city && <span>{g.seat_city}</span>}
                            {g.founded_year && (
                              <span>
                                {bg ? `Вписана ${g.founded_year} г.` : `Est. ${g.founded_year}`}
                              </span>
                            )}
                            {g.capital_eur != null && (
                              <span>
                                {bg ? "Капитал" : "Capital"} {formatMoney(g.capital_eur)}
                              </span>
                            )}
                            {g.vat_valid === true && <span className="text-ok">VIES ДДС ✓</span>}
                            {g.vat_valid === false && <span className="text-accent">ДДС ✕</span>}
                          </div>
                        </td>
                        <td className="py-3.5 pl-4 align-top tnum">
                          <span className="font-medium">{g.total_awards}</span>{" "}
                          <span className="text-muted text-[11.5px]">
                            ({g.direct_awards} {bg ? "дир." : "direct"} /{" "}
                            <span style={{ color: g.consortium_awards > 0 ? C.accent : undefined }}>
                              {g.consortium_awards} ДЗЗД
                            </span>
                            )
                          </span>
                        </td>
                        <td className="py-3.5 pl-4 text-right align-top tnum">
                          <span style={{ color: g.single_bid_rate_pct >= 60 ? C.accent : C.ink2 }}>
                            {formatNumber(g.single_bid_rate_pct, lang, 0)}%
                          </span>
                        </td>
                        <td className="py-3.5 pl-4 text-right align-top tnum font-medium">
                          {formatMoney(g.total_eur, true)}
                        </td>
                        <td className="py-3.5 pl-6 align-top">
                          <div className="mt-1.5 h-2.5 bg-sunk w-full">
                            <div className="h-full flex" style={{ width: `${barW}%` }}>
                              <div style={{ width: `${100 - dzzdPct}%`, background: "#142f55" }} />
                              <div style={{ width: `${dzzdPct}%`, background: C.accent }} />
                            </div>
                          </div>
                          <div className="mt-1 flex justify-between text-[10.5px] text-muted tnum">
                            <span>
                              {dzzdPct > 0
                                ? `${Math.round(dzzdPct)}% ${bg ? "чрез ДЗЗД" : "via ДЗЗД"}`
                                : bg
                                ? "100% директно"
                                : "100% direct"}
                            </span>
                            <span>{open ? "▲" : "▼"}</span>
                          </div>
                        </td>
                      </tr>

                      {open && (
                        <tr className="bg-surface border-b border-ink">
                          <td />
                          <td colSpan={5} className="py-5 pr-4">
                            <div className="grid grid-cols-12 gap-6 text-[12px]">
                              <div className="col-span-12 md:col-span-4 space-y-2.5">
                                <div className="eyebrow">{bg ? "Търговски регистър · Управление" : "Commercial Register · Governance"}</div>
                                {g.owners.length > 0 && (
                                  <div>
                                    <span className="text-muted">{bg ? "Собственици: " : "Owners: "}</span>
                                    <span className="text-ink">{g.owners.join(" · ")}</span>
                                  </div>
                                )}
                                {g.managers.length > 0 && (
                                  <div>
                                    <span className="text-muted">{bg ? "Представляващи / СД: " : "Directors / Managers: "}</span>
                                    <span className="text-ink">{g.managers.join(" · ")}</span>
                                  </div>
                                )}
                                {g.consortium_aliases.length > 0 && (
                                  <div>
                                    <span className="text-muted">{bg ? "Участие в ДЗЗД: " : "ДЗЗД vehicles: "}</span>
                                    <span className="text-ink-2">{g.consortium_aliases.join(" · ")}</span>
                                  </div>
                                )}
                                {g.co_partners.length > 0 && (
                                  <div>
                                    <span className="text-muted">{bg ? "Най-чести партньори: " : "Co-bidding partners: "}</span>
                                    <span className="text-ink-2">
                                      {g.co_partners.map((p) => `${p.name} (${p.joint_awards})`).join(" · ")}
                                    </span>
                                  </div>
                                )}
                                <div className="pt-1">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onFilterSearch(g.name.split(" ")[0].length > 3 ? g.name : g.uic || g.name);
                                    }}
                                    className="text-[12px] font-medium underline underline-offset-4 hover:text-accent"
                                  >
                                    {bg ? "Филтрирай всички договори в регистъра →" : "Filter all contracts in register →"}
                                  </button>
                                </div>
                              </div>

                              <div className="col-span-12 md:col-span-4 space-y-1.5">
                                <div className="eyebrow">{bg ? "Основни възложители" : "Top contracting authorities"}</div>
                                {g.top_buyers.map((b) => (
                                  <div key={b.buyer_name} className="flex items-baseline justify-between gap-3 py-0.5">
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onFilterSearch(b.buyer_name);
                                      }}
                                      className="text-left truncate text-ink-2 hover:text-ink hover:underline underline-offset-4"
                                    >
                                      {b.buyer_name}
                                    </button>
                                    <span className="tnum shrink-0">
                                      {b.awards} · {formatMoney(b.eur, true)}
                                    </span>
                                  </div>
                                ))}
                              </div>

                              <div className="col-span-12 md:col-span-4 space-y-1.5">
                                <div className="eyebrow">{bg ? "Най-големи договори" : "Largest contracts"}</div>
                                {g.top_contracts.map((c) => (
                                  <button
                                    key={c.external_id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenContractId(c.external_id);
                                    }}
                                    className="w-full text-left flex items-baseline justify-between gap-3 py-0.5 group"
                                  >
                                    <span className="truncate text-ink-2 group-hover:text-ink group-hover:underline underline-offset-4">
                                      {c.via_dzzd && <span className="font-mono text-[10.5px] text-accent mr-1">[ДЗЗД]</span>}
                                      {c.title_bg}
                                    </span>
                                    <span className="tnum shrink-0">{formatMoney(c.value_eur, true)}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 3: 99.5%–100% CEILING-PRICE SNIPERS
         ══════════════════════════════════════════════════════════════════ */}
      {tab === "snipers" && (
        <div>
          {forensics.price_distribution && <PriceCeilingChart data={forensics.price_distribution} lang={lang} />}
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] min-w-[780px]">
              <thead>
                <tr className="border-b border-ink">
                  <th className="eyebrow text-left font-medium py-2 w-24">{bg ? "% от максимума" : "% of maximum"}</th>
                  <th className="eyebrow text-right font-medium py-2 pr-6 w-28">{bg ? "Под тавана с" : "Below max by"}</th>
                  <th className="eyebrow text-left font-medium py-2">{bg ? "Поръчка · Възложител → Изпълнител" : "Contract · Authority → Winner"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4">{bg ? "Максимум" : "Maximum"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4">{bg ? "Договор" : "Awarded"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4 w-16">{bg ? "Риск" : "Risk"}</th>
                </tr>
              </thead>
              <tbody>
                {forensics.ceiling_snipers.map((sItem) => (
                  <tr
                    key={sItem.external_id}
                    onClick={() => onOpenContractId(sItem.external_id)}
                    className="border-b border-rule hover:bg-surface cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 font-mono text-[13px] font-medium align-top" style={{ color: C.accent }}>
                      {formatNumber(sItem.match_pct, lang, 2)}%
                    </td>
                    <td className="py-3.5 pr-6 text-right font-mono text-[12px] text-muted align-top">
                      −{formatMoney(sItem.gap_eur)}
                    </td>
                    <td className="py-3.5 pr-4 align-top">
                      <div className="font-medium text-ink group-hover:underline underline-offset-4 line-clamp-1">
                        {sItem.title_bg}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-muted">
                        <span>{sItem.buyer_name}</span>
                        <span className="text-faint">→</span>
                        <span className="text-ink-2">{sItem.winner_name}</span>
                        <UicLink uic={sItem.winner_uic} />
                      </div>
                    </td>
                    <td className="py-3.5 pl-4 text-right tnum text-muted align-top">{formatMoney(sItem.estimated_eur)}</td>
                    <td className="py-3.5 pl-4 text-right tnum font-medium align-top">{formatMoney(sItem.awarded_eur)}</td>
                    <td className="py-3.5 pl-4 text-right tnum align-top" style={{ color: riskTextColor(sItem.risk_score) }}>
                      {sItem.risk_score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 4: THE "ИНЖЕНЕРИНГ" DESIGN-BUILD LOOPHOLE
         ══════════════════════════════════════════════════════════════════ */}
      {tab === "engineering" && (
        <div>
          <div className="mb-5">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-muted tnum">
              <span>
                {bg ? "Всички договори за инженеринг:" : "All design-and-build contracts:"}{" "}
                <strong className="text-ink font-medium">{formatMoney(s.engineering_loophole_eur, true)}</strong>
              </span>
              <span>
                {bg ? "От тях с един кандидат:" : "Of which single-bidder:"}{" "}
                <strong className="font-medium" style={{ color: C.accent }}>
                  {formatNumber(s.engineering_single_bid_pct, lang, 1)}%
                </strong>
              </span>
              {s.engineering_avg_ceiling_pct != null && (
                <span>
                  {bg ? "Средна цена спрямо максимума:" : "Average price vs. maximum:"}{" "}
                  <strong className="text-ink font-medium">{formatNumber(s.engineering_avg_ceiling_pct, lang, 1)}%</strong>
                </span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] min-w-[760px]">
              <thead>
                <tr className="border-b border-ink">
                  <th className="eyebrow text-left font-medium py-2 w-16">{bg ? "Риск" : "Risk"}</th>
                  <th className="eyebrow text-left font-medium py-2">{bg ? "Обект · Възложител → Изпълнител" : "Project · Authority → Contractor"}</th>
                  <th className="eyebrow text-left font-medium py-2 pl-4">{bg ? "Обхват" : "Bundle"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4">{bg ? "Оферти" : "Bids"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4">{bg ? "Стойност" : "Value"}</th>
                </tr>
              </thead>
              <tbody>
                {forensics.engineering_loophole.map((eItem) => (
                  <tr
                    key={eItem.external_id}
                    onClick={() => onOpenContractId(eItem.external_id)}
                    className="border-b border-rule hover:bg-surface cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 tnum font-medium align-top" style={{ color: riskTextColor(eItem.risk_score) }}>
                      {eItem.risk_score}
                    </td>
                    <td className="py-3.5 pr-4 align-top">
                      <div className="font-medium text-ink group-hover:underline underline-offset-4 line-clamp-1">
                        {eItem.title_bg}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-muted">
                        <span>{eItem.buyer_name}</span>
                        {eItem.winner_name && (
                          <>
                            <span className="text-faint">→</span>
                            <span className="text-ink-2">{eItem.winner_name}</span>
                            <UicLink uic={eItem.winner_uic} />
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 pl-4 align-top text-[11.5px]">
                      <span className="font-mono text-ink-2">
                        {eItem.has_author_supervision
                          ? bg
                            ? "Проект + СМР + Авт. надзор"
                            : "Design + Build + Self-Supervision"
                          : bg
                          ? "Проектиране + СМР"
                          : "Design + Build"}
                      </span>
                    </td>
                    <td className="py-3.5 pl-4 text-right tnum align-top">
                      {eItem.bids_count === 1 ? (
                        <span style={{ color: C.accent }}>{bg ? "1 оферта" : "1 bid"}</span>
                      ) : eItem.bids_count ? (
                        <span>{eItem.bids_count}</span>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                    <td className="py-3.5 pl-4 text-right tnum font-medium align-top">
                      <div>{formatMoney(eItem.value_eur)}</div>
                      {eItem.match_pct != null && (
                        <div className="text-[11px] text-muted">{formatNumber(eItem.match_pct, lang, 1)}%</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 5: COMMERCIAL REGISTER ANOMALIES, DIRECT AWARDS & ANNEXES
         ══════════════════════════════════════════════════════════════════ */}
      {tab === "registry" && (
        <div className="space-y-10">
          {/* Sub-section A: Commercial Register & VIES Capacity Anomalies */}
          <div>
            <div className="flex items-baseline justify-between border-b border-ink pb-2 mb-4">
              <h3 className="text-[14px] font-medium">
                {bg
                  ? "А. Фирми, чийто профил не съответства на поръчката"
                  : "A. Companies whose profile doesn't match the contract"}
              </h3>
              <span className="eyebrow tnum">{forensics.capacity_anomalies.length}</span>
            </div>

            {forensics.capacity_anomalies.length === 0 ? (
              <p className="text-[12.5px] text-muted">
                {bg ? "Няма засечени регистърни несъответствия в текущия прозорец." : "No registry mismatches detected in current window."}
              </p>
            ) : (
              <div className="divide-y divide-rule border-b border-rule">
                {forensics.capacity_anomalies.map((cItem) => (
                  <div
                    key={cItem.external_id}
                    onClick={() => onOpenContractId(cItem.external_id)}
                    className="py-4 grid grid-cols-12 gap-x-6 gap-y-2 hover:bg-surface cursor-pointer transition-colors group"
                  >
                    <div className="col-span-12 lg:col-span-7">
                      <div className="text-[13.5px] font-medium text-ink group-hover:underline underline-offset-4">
                        {cItem.title_bg}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-muted">
                        <span>{cItem.buyer_name}</span>
                        <span className="text-faint">→</span>
                        <span className="text-ink-2 font-medium">{cItem.winner_name}</span>
                        <UicLink uic={cItem.winner_uic} />
                      </div>
                      <p className="mt-1.5 text-[12px] text-ink-2 leading-relaxed">
                        {bg ? cItem.detail_bg : cItem.detail_en}
                      </p>
                    </div>
                    <div className="col-span-12 lg:col-span-5 flex lg:justify-end items-start gap-6 text-[12px] tnum">
                      <div className="text-muted">
                        {cItem.founded_year && (
                          <div>
                            {bg ? "Учредена:" : "Est.:"} <span className="text-ink">{cItem.founded_year}</span>
                          </div>
                        )}
                        {cItem.capital_eur != null && (
                          <div>
                            {bg ? "Капитал:" : "Capital:"}{" "}
                            <span style={{ color: cItem.capital_eur <= 250 ? C.accent : C.ink }}>
                              {formatMoney(cItem.capital_eur)}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-[14px] font-medium text-ink">{formatMoney(cItem.value_eur)}</div>
                        <div className="text-[11px]" style={{ color: riskTextColor(cItem.risk_score) }}>
                          {bg ? "Риск" : "Risk"} {cItem.risk_score}/100
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sub-section B & C: Direct No-Call Awards & Post-Award Annex Clusters */}
          <div className="grid grid-cols-12 gap-8">
            <div className="col-span-12 lg:col-span-7">
              <div className="flex items-baseline justify-between border-b border-ink pb-2 mb-3">
                <h3 className="text-[14px] font-medium">
                  {bg ? "Б. Възложени без конкурс (пряко договаряне)" : "B. Awarded without a tender (direct negotiation)"}
                </h3>
                <span className="eyebrow tnum">{formatMoney(s.direct_awards_eur, true)}</span>
              </div>
              <div className="divide-y divide-rule">
                {forensics.direct_awards.slice(0, 10).map((dItem) => (
                  <button
                    key={dItem.external_id}
                    onClick={() => onOpenContractId(dItem.external_id)}
                    className="w-full text-left py-3 flex items-start justify-between gap-4 hover:bg-surface transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-ink group-hover:underline underline-offset-4 line-clamp-1">
                        {dItem.title_bg}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-muted truncate">
                        {dItem.buyer_name} → <span className="text-ink-2">{dItem.winner_name || "—"}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tnum">
                      <div className="text-[13px] font-medium" style={{ color: C.accent }}>
                        {formatMoney(dItem.value_eur, true)}
                      </div>
                      <div className="text-[11px] text-muted">{dItem.publication_date}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="col-span-12 lg:col-span-5">
              <div className="flex items-baseline justify-between border-b border-ink pb-2 mb-3">
                <h3 className="text-[14px] font-medium">
                  {bg ? "В. Договори, изменяни многократно с анекси" : "C. Contracts amended repeatedly"}
                </h3>
                <span className="eyebrow tnum">{forensics.annex_clusters.length}</span>
              </div>
              <div className="divide-y divide-rule">
                {forensics.annex_clusters.slice(0, 8).map((ax, i) => (
                  <div key={`${ax.buyer_name}-${i}`} className="py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[12.5px] font-medium text-ink truncate">{ax.buyer_name}</span>
                      <span className="font-mono text-[11.5px] shrink-0" style={{ color: C.accent }}>
                        {ax.annex_count} {bg ? "анекса" : "annexes"} · {formatMoney(ax.max_contract_eur, true)}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-ink-2 truncate mt-0.5">→ {ax.winner_name}</div>
                    {ax.sample_contracts[0] && (
                      <button
                        onClick={() => onOpenContractId(ax.sample_contracts[0].external_id)}
                        className="mt-1 text-[11.5px] text-muted hover:text-ink underline underline-offset-4 text-left line-clamp-1"
                      >
                        {ax.sample_contracts[0].title_bg}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="mt-10 pt-4 border-t border-rule text-[11.5px] text-muted max-w-[92ch] leading-relaxed">
        {bg
          ? "Моделите се откриват автоматично от публични данни (ЦАИС ЕОП/TED, Търговски регистър, VIES) и може да съдържат грешки. Те са отправна точка за въпроси — например заявление по ЗДОИ, достъпно в прозореца на всяка поръчка — а не обвинение в нарушение."
          : "Patterns are detected automatically from public data (CAIS EOP/TED, Commercial Register, VIES) and may contain errors. They are a starting point for questions — for example a freedom-of-information request, available in each contract's panel — not an allegation of wrongdoing."}
      </p>
    </section>
  );
}
