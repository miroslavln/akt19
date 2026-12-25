import json
import os
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
import httpx
from sqlalchemy.orm import Session

from ..models import PublicWorksProject

# Reference Bulgarian Construction & Public Works Unit-Cost Benchmarks (EUR, excl. extreme tunnels/mega-structures)
BENCHMARKS: Dict[str, Dict[str, Any]] = {
    "road_municipal_km": {
        "min": 110_000,
        "max": 480_000,
        "unit": "km",
        "unit_bg": "км",
        "unit_en": "km",
        "label_bg": "Общински път / улична рехабилитация (€110k–€480k / км)",
        "label_en": "Municipal road / street rehabilitation (€110k–€480k / km)",
    },
    "road_national_km": {
        "min": 320_000,
        "max": 980_000,
        "unit": "km",
        "unit_bg": "км",
        "unit_en": "km",
        "label_bg": "Републикански път основен ремонт (€320k–€980k / км)",
        "label_en": "National republican road major overhaul (€320k–€980k / km)",
    },
    "highway_km": {
        "min": 3_800_000,
        "max": 11_500_000,
        "unit": "km",
        "unit_bg": "км",
        "unit_en": "km",
        "label_bg": "Автомагистрала / скоростен път (€3.8M–€11.5M / км)",
        "label_en": "Motorway / expressway construction (€3.8M–€11.5M / km)",
    },
    "street_m": {
        "min": 140,
        "max": 620,
        "unit": "m",
        "unit_bg": "л.м.",
        "unit_en": "linear m",
        "label_bg": "Улична настилка и тротоари (€140–€620 / л.м.)",
        "label_en": "Urban street & sidewalk resurfacing (€140–€620 / m)",
    },
    "water_pipe_m": {
        "min": 160,
        "max": 600,
        "unit": "m",
        "unit_bg": "л.м.",
        "unit_en": "linear m",
        "label_bg": "Подмяна на водопровод / канализация (€160–€600 / л.м.)",
        "label_en": "Water main / sewer pipeline replacement (€160–€600 / m)",
    },
    "parks_m2": {
        "min": 60,
        "max": 240,
        "unit": "m2",
        "unit_bg": "кв.м",
        "unit_en": "m²",
        "label_bg": "Парково благоустрояване / алеи / площадки (€60–€240 / кв.м)",
        "label_en": "Park landscaping / alleys / playgrounds (€60–€240 / m²)",
    },
    "building_renovation_m2": {
        "min": 180,
        "max": 680,
        "unit": "m2",
        "unit_bg": "кв.м",
        "unit_en": "m²",
        "label_bg": "Саниране / основен ремонт на публична сграда (€180–€680 / кв.м)",
        "label_en": "Public building renovation / energy retrofit (€180–€680 / m²)",
    },
    "building_new_m2": {
        "min": 800,
        "max": 1_650,
        "unit": "m2",
        "unit_bg": "кв.м",
        "unit_en": "m²",
        "label_bg": "Ново строителство на публична сграда (€800–€1,650 / кв.м)",
        "label_en": "New public building construction (€800–€1,650 / m²)",
    },
    "grid_poles_unit": {
        "min": 1_800,
        "max": 9_500,
        "unit": "poles",
        "unit_bg": "бр. стълбове",
        "unit_en": "towers/poles",
        "label_bg": "Ремонт / АКЗ на електропреносни стълбове (€1.8k–€9.5k / бр.)",
        "label_en": "Power transmission tower maintenance (€1.8k–€9.5k / unit)",
    },
}


def _parse_bg_number(raw: str) -> Optional[float]:
    cleaned = raw.strip().replace(" ", "").replace("\u00a0", "")
    # Handle 12,45 -> 12.45 or 12500
    if "," in cleaned and "." in cleaned:
        cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        cleaned = cleaned.replace(",", ".")
    try:
        val = float(cleaned)
        return val if val > 0 else None
    except ValueError:
        return None


def extract_physical_scope(project: PublicWorksProject) -> Dict[str, Any]:
    """
    Extract measurable physical quantities (km, m2, linear m, towers/units) from Bulgarian/English
    tender title & description, and benchmark unit cost against Bulgarian engineering reference norms.
    """
    text = f"{project.title_bg or ''} {project.description_bg or ''}"
    text_lower = text.lower()
    val_eur = project.effective_value_eur or 0.0

    result: Dict[str, Any] = {
        "quantity": None,
        "unit": None,
        "unit_label_bg": None,
        "unit_label_en": None,
        "unit_cost_eur": None,
        "benchmark_min_eur": None,
        "benchmark_max_eur": None,
        "benchmark_label_bg": None,
        "benchmark_label_en": None,
        "ratio_to_benchmark_max": None,
        "has_quantified_scope": False,
        "price_to_estimate_pct": None,
    }

    if project.estimated_value_eur and project.awarded_value_eur and project.estimated_value_eur > 0:
        result["price_to_estimate_pct"] = round((project.awarded_value_eur / project.estimated_value_eur) * 100.0, 2)

    # Check if text contains any physical engineering metrics at all
    scope_tokens = re.findall(
        r"\b\d+[.,]?\d*\s*(?:км|km|кв\.?\s*м|м2|m2|м²|л\.?\s*м|метра|метър|бр\.?|броя|тона|т\b)",
        text_lower,
    )
    if scope_tokens:
        result["has_quantified_scope"] = True

    # 1. Kilometers (for roads/highways/rail/pipelines) — exclude "400 kV" etc.
    km_matches = re.findall(r"(\d{1,4}(?:[.,]\d{1,3})?)\s*(?:км|km)\b", text_lower)
    if km_matches and project.work_category in ("road_infrastructure", "water_sewage", "other_construction"):
        kms = sorted({v for m in km_matches if (v := _parse_bg_number(m)) is not None and 0.15 <= v <= 350})
        if kms:
            qty = sum(kms) if len(kms) <= 3 and "участък" in text_lower and max(kms) < 15 else max(kms)
            if "автомагистрал" in text_lower or "скоростен път" in text_lower:
                bm = BENCHMARKS["highway_km"]
            elif project.governance_level == "national" or "републикански път" in text_lower or "път ii" in text_lower or "път iii" in text_lower:
                bm = BENCHMARKS["road_national_km"]
            else:
                bm = BENCHMARKS["road_municipal_km"]
            return _populate_benchmark(result, qty, val_eur, bm)

    # 2. Square meters (m² / кв.м) for buildings, schools, parks, paving
    m2_matches = re.findall(r"(?:рзп\s*)?(\d{2,7}(?:[.,]\d{1,2})?)\s*(?:кв\.?\s*м|м2|m2|м²)\b", text_lower)
    if m2_matches:
        areas = [v for m in m2_matches if (v := _parse_bg_number(m)) is not None and 40 <= v <= 250_000]
        if areas:
            qty = max(areas)
            if project.work_category == "parks_urban":
                bm = BENCHMARKS["parks_m2"]
            elif any(k in text_lower for k in ["ново строителство", "изграждане на нова сграда", "нов корпус"]):
                bm = BENCHMARKS["building_new_m2"]
            else:
                bm = BENCHMARKS["building_renovation_m2"]
            return _populate_benchmark(result, qty, val_eur, bm)

    # 3. Linear meters (л.м. / м) for water mains, sewerage, streets
    lm_matches = re.findall(r"(\d{2,6}(?:[.,]\d{1,2})?)\s*(?:л\.?\s*м\.?|линейни метра|м\.)\b", text_lower)
    if not lm_matches and project.work_category in ("water_sewage", "road_infrastructure"):
        lm_matches = re.findall(r"(?:дължина|общо|трасе)\s*(?:от|:)?\s*(\d{2,6}(?:[.,]\d{1,2})?)\s*м\b", text_lower)
    if lm_matches:
        lengths = [v for m in lm_matches if (v := _parse_bg_number(m)) is not None and 50 <= v <= 80_000]
        if lengths:
            qty = max(lengths)
            bm = BENCHMARKS["water_pipe_m"] if project.work_category == "water_sewage" else BENCHMARKS["street_m"]
            return _populate_benchmark(result, qty, val_eur, bm)

    # 4. Power grid poles / towers (бр. стълбове)
    if project.work_category == "energy_grid" and "стълб" in text_lower:
        pole_matches = re.findall(r"(?:общо\s*)?(\d{1,4})\s*бр\.?", text_lower)
        poles = [v for m in pole_matches if (v := _parse_bg_number(m)) is not None and 3 <= v <= 1000]
        if poles:
            qty = max(poles)
            return _populate_benchmark(result, qty, val_eur, BENCHMARKS["grid_poles_unit"])

    return result


def _populate_benchmark(result: Dict[str, Any], qty: float, val_eur: float, bm: Dict[str, Any]) -> Dict[str, Any]:
    result["has_quantified_scope"] = True
    result["quantity"] = round(qty, 2)
    result["unit"] = bm["unit"]
    result["unit_label_bg"] = bm["unit_bg"]
    result["unit_label_en"] = bm["unit_en"]
    result["benchmark_min_eur"] = bm["min"]
    result["benchmark_max_eur"] = bm["max"]
    result["benchmark_label_bg"] = bm["label_bg"]
    result["benchmark_label_en"] = bm["label_en"]
    if val_eur > 0 and qty > 0:
        unit_cost = round(val_eur / qty, 2)
        result["unit_cost_eur"] = unit_cost
        result["ratio_to_benchmark_max"] = round(unit_cost / bm["max"], 2)
    return result


def evaluate_project_fraud_and_sanity(project: PublicWorksProject) -> None:
    """
    Run multi-signal procurement fraud & engineering price-sanity checks on a project.
    Populates risk_score, risk_level, sanity_verdict, flags_json, extracted_metrics_json,
    ai_summary_bg/en, and zdoi_questions_json.
    """
    metrics = extract_physical_scope(project)
    flags: List[Dict[str, Any]] = []
    val_eur = project.effective_value_eur or 0.0
    text_lower = f"{project.title_bg or ''} {project.description_bg or ''}".lower()

    # 1. Unit-Cost Anomaly ("Does the money make sense?")
    ratio = metrics.get("ratio_to_benchmark_max")
    unit_cost = metrics.get("unit_cost_eur")
    if ratio and unit_cost:
        u_bg = metrics["unit_label_bg"]
        u_en = metrics["unit_label_en"]
        bm_max = metrics["benchmark_max_eur"]
        if ratio >= 2.0:
            flags.append({
                "code": "EXTREME_UNIT_COST",
                "severity": "critical",
                "points": 38,
                "title_bg": f"Екстремно завишена единична цена ({ratio:.1f}x над нормата)",
                "title_en": f"Extreme Unit-Cost Anomaly ({ratio:.1f}x above engineering benchmark)",
                "detail_bg": (
                    f"Изчислената цена е €{unit_cost:,.0f} / {u_bg} "
                    f"при референтен таван €{bm_max:,.0f} / {u_bg} за този вид СМР."
                ),
                "detail_en": (
                    f"Implied unit cost is €{unit_cost:,.0f} per {u_en}, "
                    f"which is {ratio:.1f}x above the upper Bulgarian reference norm of €{bm_max:,.0f} per {u_en}."
                ),
            })
        elif ratio >= 1.3:
            flags.append({
                "code": "HIGH_UNIT_COST",
                "severity": "high",
                "points": 24,
                "title_bg": f"Висока единична цена ({ratio:.1f}x над обичайния таван)",
                "title_en": f"Elevated Unit Cost ({ratio:.1f}x above reference ceiling)",
                "detail_bg": (
                    f"Цената от €{unit_cost:,.0f} / {u_bg} надхвърля стандартния инженерен диапазон "
                    f"(до €{bm_max:,.0f} / {u_bg}) и изисква проверка на КСС."
                ),
                "detail_en": (
                    f"Unit cost of €{unit_cost:,.0f} per {u_en} exceeds typical Bulgarian engineering ceilings "
                    f"(up to €{bm_max:,.0f} per {u_en}) and warrants Bill-of-Quantities inspection."
                ),
            })

    # 2. Opaque / Unquantified Physical Scope on High-Value Contract
    if not metrics["has_quantified_scope"] and val_eur >= 200_000 and project.notice_type != "modification":
        pts = 24 if val_eur >= 800_000 else 16
        sev = "high" if val_eur >= 800_000 else "medium"
        flags.append({
            "code": "OPAQUE_SCOPE_HIGH_BUDGET",
            "severity": sev,
            "points": pts,
            "title_bg": "Липса на конкретни физически обеми при висок бюджет",
            "title_en": "Opaque Physical Scope on High-Value Budget",
            "detail_bg": (
                f"Поръчка за €{val_eur:,.0f} без посочени в обявлението "
                f"квадратура (кв.м), дължина (км/м) или точни количества СМР — затруднява гражданския контрол дали парите са оправдани."
            ),
            "detail_en": (
                f"A €{val_eur:,.0f} public works contract lacks measurable physical quantities "
                f"(km, m², linear meters, or unit counts) in its public description, making external price sanity checks opaque."
            ),
        })

    # 3. Single-Bidder Tender
    if project.bids_count == 1:
        flags.append({
            "code": "SINGLE_BIDDER",
            "severity": "high",
            "points": 25,
            "title_bg": "Единствен кандидат (липса на реална конкуренция)",
            "title_en": "Single-Bidder Award (Zero Competition)",
            "detail_bg": (
                "Подадена е само 1 оферта. Чест индикатор за ограничителни заложени критерии "
                "или техническа спецификация, писана за конкретен изпълнител."
            ),
            "detail_en": (
                "Only 1 bid was submitted. Classic red flag for tailored qualification requirements "
                "or restrictive technical specs discouraging rival contractors."
            ),
        })

    # 4. Ceiling-Price Bid Match (98.5% - 100.05% of Estimated Budget)
    pct = metrics.get("price_to_estimate_pct")
    # An exact 100.00% match with several bidders is almost always the buyer re-publishing the awarded value
    # as the "estimate" in the award notice, not bid behaviour — skip it to avoid false positives.
    exact_artifact = pct is not None and abs(pct - 100.0) < 0.01 and project.bids_count != 1
    if pct is not None and 98.5 <= pct <= 100.2 and not exact_artifact:
        diff_eur = abs((project.estimated_value_eur or 0) - (project.awarded_value_eur or 0))
        is_single = project.bids_count == 1
        pts = 26 if is_single else 17
        sev = "critical" if (is_single and pct >= 99.5) else "high"
        flags.append({
            "code": "CEILING_PRICE_MATCH",
            "severity": sev,
            "points": pts,
            "title_bg": f"Оферта на {pct:.2f}% от максималната прогнозна стойност",
            "title_en": f"Bid Clustered at {pct:.2f}% of Maximum Estimated Budget",
            "detail_bg": (
                f"Договорената цена (€{project.awarded_value_eur:,.2f}) е само с €{diff_eur:,.2f} под максималния таван "
                f"(€{project.estimated_value_eur:,.2f})"
                + (" при единствен участник — нулев ценови натиск." if is_single else " — съмнение за предварително договаряне.")
            ),
            "detail_en": (
                f"Awarded price (€{project.awarded_value_eur:,.2f}) is within €{diff_eur:,.2f} ({pct:.2f}%) of the authority's maximum ceiling "
                f"(€{project.estimated_value_eur:,.2f})"
                + (" with a single bidder — zero competitive discount." if is_single else " — potential bid coordination or price signalling.")
            ),
        })
    elif pct is not None and pct > 100.2:
        flags.append({
            "code": "ABOVE_ESTIMATE_AWARD",
            "severity": "high",
            "points": 22,
            "title_bg": f"Договор над прогнозната стойност ({pct:.1f}%)",
            "title_en": f"Award Exceeds Estimated Budget ({pct:.1f}%)",
            "detail_bg": f"Възложената сума (€{project.awarded_value_eur:,.0f}) надвишава първоначалната прогнозна стойност (€{project.estimated_value_eur:,.0f}).",
            "detail_en": f"Awarded contract (€{project.awarded_value_eur:,.0f}) exceeds the published estimated budget (€{project.estimated_value_eur:,.0f}).",
        })

    # 5. Direct / Negotiated Procedure Without Prior Call
    proc_low = (project.procedure_type or "").lower()
    if any(p in proc_low for p in ["neg-wo-call", "direct", "negotiated-without"]):
        flags.append({
            "code": "DIRECT_NEGOTIATED_AWARD",
            "severity": "critical",
            "points": 32,
            "title_bg": "Пряко договаряне без публично състезание",
            "title_en": "Direct Negotiated Award Without Public Call",
            "detail_bg": (
                "Поръчката е възложена чрез договаряне без предварително обявление (чл. 79 ЗОП). "
                "Често се злоупотребява с мотива „неотложност“ или „аварийност“ за заобикаляне на търг."
            ),
            "detail_en": (
                "Awarded via negotiated procedure without prior publication (Art. 79 ZOP). "
                "Frequently abused under 'emergency/urgency' claims to hand-pick contractors without open competition."
            ),
        })

    # 6. Ultra-Short Bid Window (< 18 days for construction)
    if project.publication_date and project.deadline_date:
        try:
            d_pub = datetime.strptime(project.publication_date[:10], "%Y-%m-%d")
            d_dl = datetime.strptime(project.deadline_date[:10], "%Y-%m-%d")
            days = (d_dl - d_pub).days
            if 1 <= days < 18 and val_eur >= 150_000:
                flags.append({
                    "code": "COMPRESSED_BID_WINDOW",
                    "severity": "medium",
                    "points": 16,
                    "title_bg": f"Съкратен срок за оферти ({days} дни за СМР)",
                    "title_en": f"Compressed Tender Deadline ({days} days for construction)",
                    "detail_bg": f"Само {days} дни между публикуване и краен срок при бюджет €{val_eur:,.0f} — недостатъчно време за външни фирми да изготвят КСС.",
                    "detail_en": f"Only {days} days given to prepare engineering Bills of Quantities for a €{val_eur:,.0f} construction tender, favoring pre-informed insiders.",
                })
        except ValueError:
            pass

    # 7. Post-Award Annex / Modification Risk
    if project.notice_type == "modification":
        mod_txt = (project.modification_reason or "").lower()
        is_benign_bank = "банкова сметка" in mod_txt or "банковата сметка" in mod_txt
        if not is_benign_bank:
            flags.append({
                "code": "POST_AWARD_MODIFICATION",
                "severity": "high",
                "points": 26,
                "title_bg": "Анекс за изменение на вече сключен договор (чл. 116 ЗОП)",
                "title_en": "Post-Award Contract Annex / Modification (Art. 116 ZOP)",
                "detail_bg": (
                    f"Договорът е изменен след възлагането. Основание: „{project.modification_reason or 'Непредвидени обстоятелства / индексация'}“. "
                    "Анексите често оскъпяват проекта след спечелване с ниска първоначална цена."
                ),
                "detail_en": (
                    f"Contract amended post-award. Stated reason: '{project.modification_reason or 'Unforeseen circumstances / indexation'}'. "
                    "Post-award annexes are a primary mechanism for inflating costs after winning a tender."
                ),
            })

    # 8. Vague "Current Repair / Patching / In-house Framework" High-Risk Wording
    if any(k in text_lower for k in ["текущ ремонт и поддръжка", "изкърпване", "непредвидени смр", "аварийно-възстановителни"]) and val_eur >= 500_000:
        flags.append({
            "code": "UNVERIFIABLE_MAINTENANCE_SCOPE",
            "severity": "medium",
            "points": 15,
            "title_bg": "Трудно проверими „текущи / аварийни ремонти“ за голяма сума",
            "title_en": "Hard-to-Audit 'Patching / Ongoing Maintenance' High Budget",
            "detail_bg": (
                "Рамкови договори за „текущ ремонт / изкърпване / аварийни СМР“ позволяват актуване на дейности, "
                "които трудно се проверяват физически след месеци."
            ),
            "detail_en": (
                "High-value contracts for 'ongoing patching / emergency repairs' are historically prone to phantom billing "
                "and double-invoicing because physical outputs rapidly degrade or lack fixed coordinates."
            ),
        })

    # 9. "Инженеринг" Design-Build + Self-Supervision Loophole
    is_eng_bundle = "инженеринг" in text_lower and any(k in text_lower for k in ["проектиране", "смр", "строител", "авторски надзор"])
    if is_eng_bundle and val_eur >= 350_000 and project.notice_type != "modification":
        has_supervision = "авторски надзор" in text_lower
        single = project.bids_count == 1
        near_ceiling = pct is not None and 98.5 <= pct <= 100.2 and not exact_artifact
        if single or near_ceiling or has_supervision:
            pts = 22 if (single and has_supervision) else 16
            sev = "high" if (single or near_ceiling) else "medium"
            flags.append({
                "code": "ENGINEERING_DESIGN_BUILD_LOOPHOLE",
                "severity": sev,
                "points": pts,
                "title_bg": "Капанът „Инженеринг“ (проектиране, СМР" + (" и авторски надзор" if has_supervision else "") + " в един договор)",
                "title_en": "Design-Build 'Inzhenering' Bundle" + (" + Self-Supervision" if has_supervision else ""),
                "detail_bg": (
                    "Обединяването на проектиране и строителство позволява търгът да се спечели преди да има готов технически проект и точна КСС"
                    + (", а изпълнителят сам осъществява авторски надзор над собствените си количества." if has_supervision else ".")
                ),
                "detail_en": (
                    "Bundling technical design with construction awards the budget ceiling before an itemised Bill of Quantities exists"
                    + (", while the builder exercises author supervision over its own scope." if has_supervision else ".")
                ),
            })

    # Preserve evidence-based flags maintained by other services (KSS audit, concentration, registry forensics)
    preserved_codes = {"KSS_LINE_ITEM_OVERPRICE", "BUYER_WINNER_CONCENTRATION", "CAPACITY_CAPITAL_AGE_ANOMALY"}
    for existing in json.loads(project.flags_json or "[]"):
        if existing.get("code") in preserved_codes:
            flags.append(existing)

    _finalize_project_scoring(project, flags, metrics)


def _finalize_project_scoring(project: PublicWorksProject, flags: List[Dict[str, Any]], metrics: Dict[str, Any]) -> None:
    raw_score = sum(int(f["points"]) for f in flags)
    score = min(100, raw_score)

    if score >= 65:
        level = "critical"
    elif score >= 40:
        level = "high"
    elif score >= 20:
        level = "medium"
    else:
        level = "low"

    codes = {f["code"] for f in flags}
    if "EXTREME_UNIT_COST" in codes or "HIGH_UNIT_COST" in codes:
        verdict = "suspicious_pricing"
    elif "OPAQUE_SCOPE_HIGH_BUDGET" in codes or "UNVERIFIABLE_MAINTENANCE_SCOPE" in codes:
        verdict = "opaque_scope"
    elif "SINGLE_BIDDER" in codes or "DIRECT_NEGOTIATED_AWARD" in codes or "CEILING_PRICE_MATCH" in codes or "BUYER_WINNER_CONCENTRATION" in codes:
        verdict = "low_competition"
    else:
        verdict = "reasonable"

    project.risk_score = score
    project.risk_level = level
    project.sanity_verdict = verdict
    project.flags_json = json.dumps(flags, ensure_ascii=False)
    project.extracted_metrics_json = json.dumps(metrics, ensure_ascii=False)

    # Generate structured bilingual sanity summary & ЗДОИ (FOIA) audit questions if not already audited by external LLM
    if project.ai_provider == "heuristic-benchmark" or not project.ai_summary_bg:
        sum_bg, sum_en, zdoi = synthesize_sanity_narrative(project, flags, metrics)
        project.ai_summary_bg = sum_bg
        project.ai_summary_en = sum_en
        project.zdoi_questions_json = json.dumps(zdoi, ensure_ascii=False)


def recompute_buyer_winner_concentration(db: Session) -> None:
    """
    Detect repeated Buyer -> Winner concentration (same contractor winning multiple contracts
    or dominant budget share from the same authority) across all projects in DB.
    """
    projects = db.query(PublicWorksProject).all()
    buyer_totals: Dict[str, Tuple[int, float]] = {}
    pair_totals: Dict[Tuple[str, str], Tuple[int, float]] = {}

    for p in projects:
        if not p.winner_name or not p.buyer_name:
            continue
        b = p.buyer_name.strip().upper()
        w = p.winner_name.strip().upper()
        v = p.effective_value_eur or 0.0
        b_cnt, b_val = buyer_totals.get(b, (0, 0.0))
        buyer_totals[b] = (b_cnt + 1, b_val + v)
        p_cnt, p_val = pair_totals.get((b, w), (0, 0.0))
        pair_totals[(b, w)] = (p_cnt + 1, p_val + v)

    for p in projects:
        if not p.winner_name or not p.buyer_name:
            continue
        b = p.buyer_name.strip().upper()
        w = p.winner_name.strip().upper()
        b_cnt, b_val = buyer_totals.get(b, (0, 0.0))
        p_cnt, p_val = pair_totals.get((b, w), (0, 0.0))

        flags: List[Dict[str, Any]] = json.loads(p.flags_json or "[]")
        flags = [f for f in flags if f.get("code") != "BUYER_WINNER_CONCENTRATION"]

        if p_cnt >= 2 and b_val > 0:
            share_pct = round((p_val / b_val) * 100.0, 1)
            if p_cnt >= 3 or share_pct >= 60.0:
                flags.append({
                    "code": "BUYER_WINNER_CONCENTRATION",
                    "severity": "high",
                    "points": 20,
                    "title_bg": f"Концентрация на договори: {p_cnt} поръчки ({share_pct}% от бюджета на възложителя)",
                    "title_en": f"Contractor Concentration: {p_cnt} awards ({share_pct}% of authority's tracked spend)",
                    "detail_bg": (
                        f"Изпълнителят „{p.winner_name}“ е спечелил {p_cnt} наблюдавани поръчки от „{p.buyer_name}“ "
                        f"на обща стойност €{p_val:,.0f} ({share_pct}% от проследения обем)."
                    ),
                    "detail_en": (
                        f"Contractor '{p.winner_name}' won {p_cnt} tracked contracts from '{p.buyer_name}' "
                        f"totaling €{p_val:,.0f} ({share_pct}% of this authority's monitored spend)."
                    ),
                })
                metrics = json.loads(p.extracted_metrics_json or "{}")
                _finalize_project_scoring(p, flags, metrics)

    db.commit()


def synthesize_sanity_narrative(
    project: PublicWorksProject,
    flags: List[Dict[str, Any]],
    metrics: Dict[str, Any],
) -> Tuple[str, str, List[Dict[str, str]]]:
    """Build clear bilingual 'Does the money make sense?' engineering & fraud assessment + ЗДОИ questions."""
    val_eur = project.effective_value_eur or 0.0
    unit_cost = metrics.get("unit_cost_eur")
    qty = metrics.get("quantity")

    # Price sanity sentence
    if unit_cost and qty:
        ratio = metrics.get("ratio_to_benchmark_max") or 1.0
        u_bg = metrics["unit_label_bg"]
        u_en = metrics["unit_label_en"]
        if ratio >= 1.3:
            price_bg = (
                f"При обем от {qty:g} {u_bg} единичната цена възлиза на €{unit_cost:,.0f}/{u_bg}, "
                f"което е {ratio:.1f} пъти над референтния таван за България — "
                f"разходът НЕ изглежда икономически обоснован без извънредни геоложки или конструктивни причини."
            )
            price_en = (
                f"For {qty:g} {u_en}, the implied unit cost is €{unit_cost:,.0f}/{u_en} — "
                f"{ratio:.1f}x above Bulgarian engineering reference ceilings. "
                f"The price does NOT make economic sense unless extraordinary structural works are proven."
            )
        else:
            price_bg = (
                f"Извлеченият физически обем ({qty:g} {u_bg}) води до единична цена €{unit_cost:,.0f}/{u_bg}, "
                f"която попада в очаквания инженерен диапазон ({metrics['benchmark_label_bg']})."
            )
            price_en = (
                f"Extracted physical scope ({qty:g} {u_en}) yields a unit cost of €{unit_cost:,.0f}/{u_en}, "
                f"which falls within normal Bulgarian reference benchmarks ({metrics['benchmark_label_en']})."
            )
    elif metrics.get("has_quantified_scope"):
        price_bg = f"Обявлението съдържа технически количества за бюджет от €{val_eur:,.0f}."
        price_en = f"The notice specifies technical quantities for a budget of €{val_eur:,.0f}."
    else:
        price_bg = (
            f"За бюджет от €{val_eur:,.0f} публичното описание не посочва конкретни квадратни метри, "
            f"километри или единични количества, което прави директната проверка на единичната цена невъзможна без отваряне на КСС."
        )
        price_en = (
            f"For a budget of €{val_eur:,.0f}, the public notice omits concrete square meters, "
            f"kilometers, or unit counts, preventing external unit-price verification without inspecting the full Bill of Quantities (КСС)."
        )

    # Competition & procurement sentence
    if not flags:
        comp_bg = "Не са открити остри червени флази в процедурата и конкуренцията."
        comp_en = "No acute procurement or competition red flags were triggered."
    else:
        titles_bg = "; ".join(f["title_bg"] for f in flags[:3])
        titles_en = "; ".join(f["title_en"] for f in flags[:3])
        comp_bg = f"Открити са {len(flags)} рискови индикатора (Риск {project.risk_score}/100): {titles_bg}."
        comp_en = f"Triggered {len(flags)} fraud/risk indicators (Risk {project.risk_score}/100): {titles_en}."

    # Tailored ЗДОИ (Access to Public Information Act) audit questions
    zdoi: List[Dict[str, str]] = [
        {
            "bg": f"Моля да предоставите одобрената Количествено-стойностна сметка (КСС) и окончателните актове Образец 19 по поръчка {project.external_id}.",
            "en": f"Please provide the approved Bill of Quantities (КСС) and signed completion certificates (Act 19) for contract {project.external_id}.",
        }
    ]
    codes = {f["code"] for f in flags}
    if "EXTREME_UNIT_COST" in codes or "HIGH_UNIT_COST" in codes or "OPAQUE_SCOPE_HIGH_BUDGET" in codes:
        zdoi.append({
            "bg": "Каква е пазарната обосновка и методиката за определяне на прогнозната единична стойност на СМР преди обявяване на поръчката?",
            "en": "What market survey and engineering methodology were used to justify the estimated unit prices prior to tender publication?",
        })
    if "SINGLE_BIDDER" in codes or "CEILING_PRICE_MATCH" in codes:
        zdoi.append({
            "bg": "Колко лица са изтеглили документацията в ЦАИС ЕОП и подавани ли са искания за разяснения относно ограничителни критерии за подбор?",
            "en": "How many entities accessed the tender dossier in CAIS EOP, and were clarification requests filed alleging restrictive qualification criteria?",
        })
    if "POST_AWARD_MODIFICATION" in codes or "DIRECT_NEGOTIATED_AWARD" in codes:
        zdoi.append({
            "bg": "Моля да предоставите техническата експертиза, доказваща наличието на „непредвидени обстоятелства“ / „неотложност“ съгласно ЗОП.",
            "en": "Please provide the independent engineering report proving 'unforeseen circumstances' or 'extreme urgency' under the Public Procurement Act.",
        })
    if "ENGINEERING_DESIGN_BUILD_LOOPHOLE" in codes:
        zdoi.append({
            "bg": "Моля да предоставите одобрения след договора технически/работен проект и окончателната КСС, изготвена от изпълнителя по инженеринга.",
            "en": "Please provide the post-award technical design and itemised Bill of Quantities (КСС) authored by the design-build contractor.",
        })
    if "CAPACITY_CAPITAL_AGE_ANOMALY" in codes:
        zdoi.append({
            "bg": "Какви доказателства за технически капацитет, собствен персонал, механизация и подизпълнители е декларирал избраният изпълнител?",
            "en": "What proof of technical capacity, in-house engineering staff, machinery, and subcontractors did the winning contractor submit?",
        })
    zdoi.append({
        "bg": "Извършван ли е независим строителен надзор и лабораторна проверка на вложените материали (дебелина на асфалт / бетон / материали) на обекта?",
        "en": "Were independent site supervision and core-sample laboratory tests conducted to verify material thickness and quality on site?",
    })

    return f"{price_bg} {comp_bg}", f"{price_en} {comp_en}", zdoi


async def run_llm_deep_audit(
    project: PublicWorksProject,
    api_key: Optional[str] = None,
    provider: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Perform an on-demand deep LLM sanity & fraud audit using Gemini or OpenAI if an API key is configured,
    or return an enriched engineering benchmark audit when running key-free.
    """
    gemini_key = (api_key if provider == "gemini" else None) or os.getenv("GEMINI_API_KEY")
    openai_key = (api_key if provider == "openai" else None) or os.getenv("OPENAI_API_KEY")
    if api_key and not provider:
        if api_key.startswith("AIza"):
            gemini_key = api_key
        else:
            openai_key = api_key

    flags = json.loads(project.flags_json or "[]")
    metrics = json.loads(project.extracted_metrics_json or "{}")

    prompt = (
        "You are a Bulgarian public procurement auditor and civil engineering cost estimator. "
        "Analyze whether this Bulgarian public works project makes economic and engineering sense, "
        "and identify specific fraud / corruption risks under Bulgaria's ZOP (Закон за обществените поръчки).\n\n"
        f"Title: {project.title_bg}\n"
        f"Authority ({project.governance_level}, {project.oblast_name_bg}): {project.buyer_name}\n"
        f"Contractor: {project.winner_name or 'Not yet awarded'}\n"
        f"Estimated Value: EUR {project.estimated_value_eur}\n"
        f"Awarded Value: EUR {project.awarded_value_eur} (Effective: EUR {project.effective_value_eur:,.2f})\n"
        f"Procedure: {project.procedure_type} | Notice Type: {project.notice_type} | Bids Count: {project.bids_count}\n"
        f"Description: {project.description_bg}\n"
        f"Extracted Engineering Metrics: {json.dumps(metrics, ensure_ascii=False)}\n"
        f"Triggered Rule Flags: {json.dumps(flags, ensure_ascii=False)}\n\n"
        "Respond strictly in JSON with keys: "
        "`summary_bg` (3-4 sentences in Bulgarian assessing if the money makes sense and main corruption risks), "
        "`summary_en` (3-4 sentences in English), "
        "`zdoi_questions` (array of 3 objects with `bg` and `en` strings: sharp Access-to-Public-Information / FOIA audit questions)."
    )

    if gemini_key:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_key}"
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                url,
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
            )
            resp.raise_for_status()
            raw_text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(raw_text)
            project.ai_summary_bg = parsed.get("summary_bg", project.ai_summary_bg)
            project.ai_summary_en = parsed.get("summary_en", project.ai_summary_en)
            if isinstance(parsed.get("zdoi_questions"), list):
                project.zdoi_questions_json = json.dumps(parsed["zdoi_questions"], ensure_ascii=False)
            project.ai_provider = "gemini-2.5-flash"
            return {"provider": project.ai_provider, "used_live_llm": True}

    if openai_key:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                json={
                    "model": "gpt-4o-mini",
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
            resp.raise_for_status()
            raw_text = resp.json()["choices"][0]["message"]["content"]
            parsed = json.loads(raw_text)
            project.ai_summary_bg = parsed.get("summary_bg", project.ai_summary_bg)
            project.ai_summary_en = parsed.get("summary_en", project.ai_summary_en)
            if isinstance(parsed.get("zdoi_questions"), list):
                project.zdoi_questions_json = json.dumps(parsed["zdoi_questions"], ensure_ascii=False)
            project.ai_provider = "gpt-4o-mini"
            return {"provider": project.ai_provider, "used_live_llm": True}

    # Key-free deep engineering & red-flag synthesis refresh
    evaluate_project_fraud_and_sanity(project)
    project.ai_provider = "heuristic-benchmark"
    return {"provider": "heuristic-benchmark", "used_live_llm": False}
