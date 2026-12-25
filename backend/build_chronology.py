"""
Fast multi-year (2022–2026) chronology exporter for Akt 19.

Fetches lightweight Bulgarian public-works (CPV 45*) summary fields from TED across 2022–2026,
computes per-year composite counts & spend broken down by fraud suspicion level (low/medium/high/critical)
for both National (Prime Ministers) and all 27 Oblast capitals (Mayors), and writes a tiny
`frontend/public/data/chronology.json` (~25 KB) for instant loading.
"""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import httpx

from .app.models import PublicWorksProject
from .app.services.fraud_sanity_engine import evaluate_project_fraud_and_sanity
from .app.services.geo_classifier import (
    OBLASTS,
    classify_governance_level,
    classify_work_category,
    extract_municipality,
    resolve_oblast,
)
from .app.services.officials import tenures_by_scope
from .app.services.ted_eop_sync import (
    TED_SEARCH_URL,
    _clean_ted_title,
    _extract_bids,
    _pick_lang_text,
    _to_eur,
)

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "frontend" / "public" / "data" / "chronology.json"

CHRONO_YEARS = [2022, 2023, 2024, 2025, 2026]
LITE_FIELDS = [
    "publication-number",
    "publication-date",
    "notice-title",
    "buyer-name",
    "buyer-city",
    "buyer-country-sub",
    "total-value",
    "total-value-cur",
    "estimated-value-proc",
    "estimated-value-cur-proc",
    "tender-value",
    "tender-value-cur",
    "BT-759-LotResult",
    "BT-760-LotResult",
    "procedure-type",
    "classification-cpv",
    "notice-type",
    "deadline-receipt-tender-date-lot",
]


async def _fetch_year(client: httpx.AsyncClient, year: int, sem: asyncio.Semaphore) -> List[Dict[str, Any]]:
    query = (
        f"buyer-country = BGR AND classification-cpv = 45* "
        f"AND publication-date >= {year}0101 AND publication-date <= {year}1231 "
        "SORT BY publication-date DESC"
    )
    notices: List[Dict[str, Any]] = []
    page = 1
    page_size = 250
    while True:
        async with sem:
            body = {"query": query, "fields": LITE_FIELDS, "limit": page_size, "page": page}
            resp = None
            for attempt in range(3):
                try:
                    resp = await client.post(
                        TED_SEARCH_URL,
                        json=body,
                        headers={"Content-Type": "application/json", "Accept": "application/json"},
                    )
                    if resp.status_code == 200:
                        break
                except Exception:
                    if attempt == 2:
                        raise
                await asyncio.sleep(0.5 * (attempt + 1))
            if not resp or resp.status_code != 200:
                break
            data = resp.json()
        batch = data.get("notices", [])
        notices.extend(batch)
        total = data.get("totalNoticeCount") or 0
        if not batch or len(notices) >= total or page >= 20:
            break
        page += 1
    print(f"[chronology] {year}: fetched {len(notices)} notices")
    return notices


def _empty_year_bucket(year: int) -> Dict[str, Any]:
    return {
        "year": year,
        "low": 0,
        "medium": 0,
        "high": 0,
        "critical": 0,
        "spend_low": 0.0,
        "spend_medium": 0.0,
        "spend_high": 0.0,
        "spend_critical": 0.0,
    }


async def build_chronology(out_path: Path = DEFAULT_OUT) -> Dict[str, Any]:
    sem = asyncio.Semaphore(5)
    async with httpx.AsyncClient(timeout=45.0) as client:
        year_batches = await asyncio.gather(*(_fetch_year(client, yr, sem) for yr in CHRONO_YEARS))

    tenures_map = tenures_by_scope()
    scopes: Dict[str, Dict[str, Any]] = {}

    # Initialize national + all 27 oblast capital scopes
    scopes["national"] = {
        "label_bg": "България · Държавно ниво",
        "label_en": "Bulgaria · National",
        "role": "pm",
        "tenures": tenures_map["national"],
        "buckets": {yr: _empty_year_bucket(yr) for yr in CHRONO_YEARS},
    }
    for code, tenures in tenures_map.items():
        if code == "national":
            continue
        ob = OBLASTS.get(code, {"bg": code, "en": code})
        scopes[code] = {
            "label_bg": ob["bg"],
            "label_en": ob["en"],
            "role": "mayor",
            "tenures": tenures,
            "buckets": {yr: _empty_year_bucket(yr) for yr in CHRONO_YEARS},
        }

    seen: set = set()
    total_scored = 0

    for yr, notices in zip(CHRONO_YEARS, year_batches):
        for n in notices:
            pub_num = n.get("publication-number")
            if not pub_num or pub_num in seen:
                continue
            seen.add(pub_num)

            title_bg = _clean_ted_title(_pick_lang_text(n.get("notice-title"), ("bul", "eng")))
            buyer_name = _pick_lang_text(n.get("buyer-name"), ("bul", "eng")) or "Неизвестен възложител"
            buyer_city = _pick_lang_text(n.get("buyer-city"), ("bul", "eng"))
            nuts_list = n.get("buyer-country-sub")
            nuts_code = nuts_list[0] if isinstance(nuts_list, list) and nuts_list else None

            oblast_code, oblast_bg, oblast_en = resolve_oblast(nuts_code, buyer_name, buyer_city, title_bg)
            municipality = extract_municipality(buyer_name, buyer_city, oblast_bg)
            gov_level = classify_governance_level(buyer_name)

            cpv_list = n.get("classification-cpv")
            cpv_code = str(cpv_list[0]) if isinstance(cpv_list, list) and cpv_list else "45000000"
            work_cat = classify_work_category(cpv_code, title_bg, None)

            raw_ntype = n.get("notice-type", "can-standard")
            notice_type = "modification" if "modif" in raw_ntype else ("award" if raw_ntype.startswith("can") else "tender")
            proc_type = n.get("procedure-type") or "open"

            est_eur = _to_eur(n.get("estimated-value-proc"), n.get("estimated-value-cur-proc"))
            tot_eur = _to_eur(n.get("total-value"), n.get("total-value-cur"))
            tend_eur = _to_eur(n.get("tender-value"), n.get("tender-value-cur"))
            awarded_eur = (tend_eur or tot_eur) if notice_type in ("award", "modification") else None
            if notice_type == "tender" and est_eur is None:
                est_eur = tot_eur
            effective_eur = awarded_eur or est_eur or 0.0

            bids_count, _ = _extract_bids(n)
            pub_date = str(n.get("publication-date") or "")[:10] or f"{yr}-06-15"
            dl_raw = n.get("deadline-receipt-tender-date-lot")
            dl_str = str(dl_raw[0])[:10] if isinstance(dl_raw, list) and dl_raw else None

            proj = PublicWorksProject(
                external_id=f"TED-{pub_num}",
                title_bg=title_bg,
                description_bg=title_bg,
                governance_level=gov_level,
                oblast_code=oblast_code,
                oblast_name_bg=oblast_bg,
                oblast_name_en=oblast_en,
                municipality=municipality,
                buyer_name=buyer_name,
                cpv_code=cpv_code,
                work_category=work_cat,
                notice_type=notice_type,
                procedure_type=proc_type,
                estimated_value_eur=est_eur,
                awarded_value_eur=awarded_eur,
                effective_value_eur=effective_eur,
                bids_count=bids_count,
                publication_date=pub_date,
                deadline_date=dl_str,
            )
            evaluate_project_fraud_and_sanity(proj)
            total_scored += 1

            rl = proj.risk_level if proj.risk_level in ("low", "medium", "high", "critical") else "low"
            spend_val = 0.0 if (notice_type == "modification" or effective_eur > 2_000_000_000) else effective_eur

            target_scope = "national" if gov_level == "national" else (oblast_code if oblast_code in scopes else None)
            if target_scope:
                b = scopes[target_scope]["buckets"][yr]
                b[rl] += 1
                b[f"spend_{rl}"] += spend_val

    # Finalize clean rounded output
    out_scopes: Dict[str, Any] = {}
    for code, sc in scopes.items():
        years_arr = []
        tot_projects = 0
        for yr in CHRONO_YEARS:
            b = sc["buckets"][yr]
            cnt = b["low"] + b["medium"] + b["high"] + b["critical"]
            tot_projects += cnt
            years_arr.append({
                "year": yr,
                "low": b["low"],
                "medium": b["medium"],
                "high": b["high"],
                "critical": b["critical"],
                "spend_low": round(b["spend_low"]),
                "spend_medium": round(b["spend_medium"]),
                "spend_high": round(b["spend_high"]),
                "spend_critical": round(b["spend_critical"]),
            })
        out_scopes[code] = {
            "label_bg": sc["label_bg"],
            "label_en": sc["label_en"],
            "role": sc["role"],
            "total": tot_projects,
            "tenures": sc["tenures"],
            "years": years_arr,
        }

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "years": CHRONO_YEARS,
        "start_date": f"{CHRONO_YEARS[0]}-01-01",
        "end_date": f"{CHRONO_YEARS[-1]}-12-31",
        "total_notices": total_scored,
        "scopes": out_scopes,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[chronology] wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB, {total_scored} notices across {CHRONO_YEARS[0]}-{CHRONO_YEARS[-1]})")
    return payload


if __name__ == "__main__":
    asyncio.run(build_chronology())
