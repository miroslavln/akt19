"use client";

import React, { useState } from "react";
import { SectionHead } from "@/components/ui";
import { formatMoney, formatNumber, getGovernanceLabel, moneyParts } from "@/lib/i18n";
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

  const summaryCards: {
    id: ForensicTab;
    label: string;
    parts: { value: string; unit: string };
    caption: string;
    color?: string;
  }[] = [
    {
      id: "captured",
      label: bg ? "Завладени възложители" : "Captured authorities",
      parts: moneyParts(s.captured_eur, lang),
      caption: bg
        ? `${s.captured_authorities_count} институции с ≥55% концентрация`
        : `${s.captured_authorities_count} buyers with ≥55% single-firm share`,
      color: RISK_SCALE[4],
    },
    {
      id: "groups",
      label: bg ? "Разкрити ДЗЗД поръчки" : "Unmasked ДЗЗД consortiums",
      parts: moneyParts(s.consortium_eur, lang),
      caption: bg
        ? `${s.consortium_awards_count} обединения · ${s.registry_enriched_firms_count} ЕИК в ТР`
        : `${s.consortium_awards_count} JV awards · ${s.registry_enriched_firms_count} registry UICs`,
    },
    {
      id: "snipers",
      label: bg ? "Снайперисти по тавана" : "99.2%–100% ceiling snipers",
      parts: moneyParts(s.ceiling_snipers_eur, lang),
      caption: bg
        ? `${s.ceiling_snipers_count} търга с 1 оферта до самия таван`
        : `${s.ceiling_snipers_count} single-bid awards at budget ceiling`,
      color: C.accent,
    },
    {
      id: "engineering",
      label: bg ? "Договори „Инженеринг“" : "Design-build 'Inzhenering'",
      parts: moneyParts(s.engineering_loophole_eur, lang),
      caption: bg
        ? `${s.engineering_single_bid_pct}% с 1 кандидат · ${s.capacity_anomalies_count + s.direct_awards_count} рег./чл.79 случая`
        : `${s.engineering_single_bid_pct}% single-bid · ${s.capacity_anomalies_count + s.direct_awards_count} registry/direct leads`,
    },
  ];

  const tabs: { id: ForensicTab; label: string; count: number }[] = [
    {
      id: "captured",
      label: bg ? "Завладени възложители" : "Captured authorities",
      count: forensics.captured_authorities.length,
    },
    {
      id: "groups",
      label: bg ? "Разкрити ДЗЗД и групи" : "Unmasked consortiums & groups",
      count: forensics.unmasked_groups.length,
    },
    {
      id: "snipers",
      label: bg ? "Снайперисти по тавана" : "Ceiling-price snipers",
      count: forensics.ceiling_snipers.length,
    },
    {
      id: "engineering",
      label: bg ? "Капанът „Инженеринг“" : "Design-build loophole",
      count: forensics.engineering_loophole.length,
    },
    {
      id: "registry",
      label: bg ? "Търговски регистър и чл. 79" : "Registry & direct awards",
      count: forensics.capacity_anomalies.length + forensics.direct_awards.length,
    },
  ];

  const maxGroupEur = Math.max(1, ...forensics.unmasked_groups.map((g) => g.total_eur));

  return (
    <section id="forensics" className="py-12 border-b border-rule scroll-mt-16">
      <SectionHead
        eyebrow={`06 — ${bg ? "Разследвания · Форензик одит" : "Forensic leads · Structural audit"}`}
        title={
          bg
            ? "Скрити мрежи от ДЗЗД, завладени бюджети и профил в Търговския регистър"
            : "Unmasked consortium networks, captured budgets & Commercial Register cross-checks"
        }
        note={
          bg
            ? "Обединенията по ЗЗД (ДЗЗД) се разгръщат до реалните дружества по 9-цифрен ЕИК и се засичат с Търговския регистър (капитал, година на учредяване, собственици) и EU VIES."
            : "Unincorporated joint ventures (ДЗЗД) are unpacked to their underlying 9-digit UIC companies and cross-referenced against Bulgaria's Commercial Register (paid-in capital, founding year, owners) and EU VIES."
        }
      />

      {/* ── 4-cell Forensic Headline Strip ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-rule border border-rule mb-8">
        {summaryCards.map((card) => {
          const active = tab === card.id;
          return (
            <button
              key={card.id}
              onClick={() => setTab(card.id)}
              className={`text-left px-5 py-5 transition-colors ${
                active ? "bg-surface" : "bg-paper hover:bg-surface"
              }`}
            >
              <div className="eyebrow flex items-center justify-between gap-2">
                <span>{card.label}</span>
                <span className={`text-[11px] ${active ? "text-ink" : "text-faint"}`}>→</span>
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5">
                <span
                  className="text-[26px] xl:text-[30px] leading-none font-light tracking-[-0.02em] tnum"
                  style={{ color: card.color ?? C.ink }}
                >
                  {card.parts.value}
                </span>
                {card.parts.unit && <span className="text-[12.5px] text-muted">{card.parts.unit}</span>}
              </div>
              <div className="text-[11.5px] text-muted mt-2 tnum">{card.caption}</div>
            </button>
          );
        })}
      </div>

      {/* ── Forensic Sub-navigation ── */}
      <nav className="flex flex-wrap gap-x-7 gap-y-2 border-b border-ink mb-6">
        {tabs.map((x) => {
          const active = tab === x.id;
          return (
            <button
              key={x.id}
              onClick={() => setTab(x.id)}
              className={`pb-3 -mb-px text-[13px] border-b-[2px] transition-colors inline-flex items-center gap-2 ${
                active ? "border-ink text-ink font-medium" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              <span>{x.label}</span>
              <span className="tnum text-[11px]" style={{ color: active ? C.accent : C.faint }}>
                {x.count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* ══════════════════════════════════════════════════════════════════
          TAB 1: CAPTURED AUTHORITIES
         ══════════════════════════════════════════════════════════════════ */}
      {tab === "captured" && (
        <div>
          <p className="text-[12.5px] text-ink-2 mb-5 max-w-[78ch] leading-relaxed">
            {bg
              ? "Възложители с минимум 3 възложени договора за строителство (над €1,2 млн. общо), при които едно и също дружество — директно или скрито в различни ДЗЗД обединения — усвоява над 55% от целия проследен ресурс."
              : "Contracting authorities with at least 3 construction awards (>€1.2M total) where a single underlying company — directly or hidden inside different ДЗЗД joint ventures — captures ≥55% of monitored spend."}
          </p>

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
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <p className="text-[12.5px] text-ink-2 max-w-[74ch] leading-relaxed">
              {bg
                ? "Национално класиране на строителните дружества след разгръщане на всички ДЗЗД обединения до реалните им участници по ЕИК. Кликнете върху ред за списък на използваните ДЗЗД-та, партньори и вписани собственици/управители в Търговския регистър."
                : "National ranking of construction contractors after unpacking all ДЗЗД joint ventures into constituent UIC companies. Click any row to inspect ДЗЗД aliases, co-bidding partners, and registered owners/directors."}
            </p>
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
                  <th className="eyebrow text-left font-medium py-2 pl-6 w-52">{bg ? "Структура на обема" : "Direct vs. ДЗЗД share"}</th>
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
          <p className="text-[12.5px] text-ink-2 mb-5 max-w-[78ch] leading-relaxed">
            {bg
              ? "Поръчки над €500 хил. с единствен подаден кандидат, чиято ценова оферта попада между 99,20% и 100,00% от максималната прогнозна стойност на възложителя — класически индикатор за липса на ценови натиск и предварително известни параметри."
              : "Single-bidder awards above €500k landing within 99.20%–100.00% of the authority's maximum estimated budget — a classic forensic indicator of zero competitive price pressure."}
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] min-w-[780px]">
              <thead>
                <tr className="border-b border-ink">
                  <th className="eyebrow text-left font-medium py-2 w-24">{bg ? "Съвпадение" : "Ceiling match"}</th>
                  <th className="eyebrow text-right font-medium py-2 pr-6 w-28">{bg ? "Разлика" : "Margin"}</th>
                  <th className="eyebrow text-left font-medium py-2">{bg ? "Поръчка · Възложител → Изпълнител" : "Contract · Authority → Winner"}</th>
                  <th className="eyebrow text-right font-medium py-2 pl-4">{bg ? "Прогноза" : "Estimate"}</th>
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
          <div className="border-l-2 border-ink pl-5 py-1 mb-6 max-w-[82ch]">
            <p className="text-[13px] text-ink leading-relaxed">
              {bg
                ? "При поръчките на „Инженеринг“ (проектиране + строителство + авторски надзор) договорът се възлага преди да съществува одобрен технически проект и подробна КСС. Когато има само 1 кандидат на ~99–100% от тавана, самият строител проектира количествата и осъществява авторски надзор над себе си."
                : "In 'Inzhenering' tenders (bundling technical design + construction + author supervision), the budget is awarded before technical drawings or an itemised Bill of Quantities exist. With a single bidder near 100% of ceiling, the builder writes its own quantities and supervises itself."}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-muted tnum">
              <span>
                {bg ? "Общ обем инженеринг:" : "Total design-build spend:"}{" "}
                <strong className="text-ink font-medium">{formatMoney(s.engineering_loophole_eur, true)}</strong>
              </span>
              <span>
                {bg ? "Дял с 1 оферта:" : "Single-bidder rate:"}{" "}
                <strong className="font-medium" style={{ color: C.accent }}>
                  {formatNumber(s.engineering_single_bid_pct, lang, 1)}%
                </strong>
              </span>
              {s.engineering_avg_ceiling_pct != null && (
                <span>
                  {bg ? "Средно достигане на прогнозата:" : "Average budget utilization:"}{" "}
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
                  ? "А. Несъответствия по ЕИК (Търговски регистър и EU VIES)"
                  : "A. Commercial Register & EU VIES Capacity Mismatches"}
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
                  {bg ? "Б. Пряко договаряне без обявление (чл. 79 ЗОП)" : "B. Direct No-Call Awards (Art. 79 ZOP)"}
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
                  {bg ? "В. Вериги от анекси след договор (чл. 116 ЗОП)" : "C. Post-Award Annex Clusters (Art. 116 ZOP)"}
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
    </section>
  );
}
