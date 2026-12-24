from typing import Any, Dict, List, Optional, Tuple
import httpx
from sqlalchemy.orm import Session

from ..models import PublicWorksProject
from .geo_classifier import (
    classify_governance_level,
    classify_work_category,
    extract_municipality,
    resolve_oblast,
    resolve_project_gps,
)
from .fraud_sanity_engine import evaluate_project_fraud_and_sanity, recompute_buyer_winner_concentration

BGN_PER_EUR = 1.95583
TED_SEARCH_URL = "https://api.ted.europa.eu/v3/notices/search"

TED_FIELDS = [
    "publication-number",
    "publication-date",
    "notice-title",
    "description-lot",
    "description-proc",
    "buyer-name",
    "buyer-city",
    "buyer-country-sub",
    "buyer-profile",
    "document-url-lot",
    "submission-url-lot",
    "winner-name",
    "winner-city",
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
    "modification-reason-description",
]


def _pick_lang_text(field_val: Any, preferred: Tuple[str, ...] = ("bul", "eng")) -> Optional[str]:
    if not field_val:
        return None
    if isinstance(field_val, str):
        return field_val.strip()
    if isinstance(field_val, list):
        return " ".join(str(x) for x in field_val if x).strip() or None
    if isinstance(field_val, dict):
        for lang in preferred:
            if lang in field_val and field_val[lang]:
                v = field_val[lang]
                return (" ".join(str(x) for x in v) if isinstance(v, list) else str(v)).strip()
        for v in field_val.values():
            if v:
                return (" ".join(str(x) for x in v) if isinstance(v, list) else str(v)).strip()
    return None


def _clean_ted_title(raw_title: Optional[str]) -> str:
    if not raw_title:
        return "Обществена поръчка за СМР"
    # TED titles look like: "България – Строителни и монтажни работи – <Actual Title>"
    parts = [p.strip() for p in raw_title.split("–") if p.strip()]
    if len(parts) >= 3:
        return " – ".join(parts[2:]).strip(' "„“')
    return raw_title.strip(' "„“')


def _to_eur(amount: Any, currency: Optional[str]) -> Optional[float]:
    if amount is None:
        return None
    if isinstance(amount, list):
        nums = []
        for x in amount:
            try:
                nums.append(float(x))
            except (TypeError, ValueError):
                pass
        val = max(nums) if nums else None
    else:
        try:
            val = float(amount)
        except (TypeError, ValueError):
            val = None
    if val is None or val <= 0:
        return None
    cur = (currency[0] if isinstance(currency, list) and currency else currency) or "EUR"
    cur = str(cur).upper()
    if cur == "BGN":
        return round(val / BGN_PER_EUR, 2)
    return round(val, 2)


def _extract_bids(notice: Dict[str, Any]) -> Tuple[Optional[int], Optional[int]]:
    vals = notice.get("BT-759-LotResult")
    types = notice.get("BT-760-LotResult")
    bids_count = None
    sme_bids = None
    if isinstance(vals, list) and isinstance(types, list):
        for t, v in zip(types, vals):
            try:
                iv = int(v)
            except (TypeError, ValueError):
                continue
            if t == "tenders":
                bids_count = iv if bids_count is None else max(bids_count, iv)
            elif t == "t-sme":
                sme_bids = iv
    elif isinstance(vals, list) and vals:
        try:
            bids_count = int(vals[0])
        except (TypeError, ValueError):
            pass
    return bids_count, sme_bids


async def sync_live_bulgarian_tenders(db: Session, limit: int = 40) -> Dict[str, int]:
    """
    Pull live Bulgarian public works procurement notices (CPV 45*) mirrored from CAIS EOP
    to the EU TED v3 API, Focusing on contract awards (can-standard), active tenders, and modifications.
    """
    inserted = 0
    updated = 0

    queries = [
        # Recent contract awards with winners, bid counts, and final prices
        ("buyer-country = BGR AND classification-cpv = 45* AND notice-type = can-standard AND publication-date >= 20250101 SORT BY publication-date DESC", max(20, int(limit * 0.7))),
        # Recent active tenders & contract modifications
        ("buyer-country = BGR AND classification-cpv = 45* AND notice-type IN (cn-standard, can-modif) AND publication-date >= 20260101 SORT BY publication-date DESC", max(10, int(limit * 0.3))),
    ]

    notices: List[Dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=20.0) as client:
        for q_str, q_limit in queries:
            resp = await client.post(
                TED_SEARCH_URL,
                json={"query": q_str, "fields": TED_FIELDS, "limit": q_limit},
                headers={"Content-Type": "application/json", "Accept": "application/json"},
            )
            if resp.status_code == 200:
                data = resp.json()
                notices.extend(data.get("notices", []))

    ins, upd = upsert_ted_notices(db, notices)
    recompute_buyer_winner_concentration(db)
    return {"inserted": ins, "updated": upd, "fetched": len(notices)}


def fetch_ted_window(since_yyyymmdd: str, max_notices: int = 4000, page_size: int = 250) -> List[Dict[str, Any]]:
    """
    Fetch every Bulgarian public-works notice (CPV 45*) published on TED since a date, page by page.
    Used by the static build so each weekly run is stateless and reproducible.
    """
    query = (
        f"buyer-country = BGR AND classification-cpv = 45* AND publication-date >= {since_yyyymmdd} "
        "SORT BY publication-date DESC"
    )
    notices: List[Dict[str, Any]] = []
    page = 1
    with httpx.Client(timeout=45.0) as client:
        while len(notices) < max_notices:
            body = {"query": query, "fields": TED_FIELDS, "limit": page_size, "page": page}
            for attempt in range(3):
                resp = client.post(
                    TED_SEARCH_URL,
                    json=body,
                    headers={"Content-Type": "application/json", "Accept": "application/json"},
                )
                if resp.status_code == 200:
                    break
                if attempt == 2:
                    resp.raise_for_status()
            data = resp.json()
            batch = data.get("notices", [])
            notices.extend(batch)
            total = data.get("totalNoticeCount") or 0
            print(f"[ted] page {page}: +{len(batch)} (total available {total}, fetched {len(notices)})")
            if not batch or len(notices) >= total:
                break
            page += 1
    return notices[:max_notices]


def upsert_ted_notices(db: Session, notices: List[Dict[str, Any]]) -> Tuple[int, int]:
    """Normalise, classify, score and upsert a list of raw TED notices."""
    inserted = 0
    updated = 0
    seen: set = set()
    for n in notices:
        pub_num = n.get("publication-number")
        if not pub_num or pub_num in seen:
            continue
        seen.add(pub_num)
        ext_id = f"TED-{pub_num}"

        raw_title_bg = _pick_lang_text(n.get("notice-title"), ("bul", "eng"))
        raw_title_en = _pick_lang_text(n.get("notice-title"), ("eng", "bul"))
        title_bg = _clean_ted_title(raw_title_bg)
        title_en = _clean_ted_title(raw_title_en)

        desc_bg = _pick_lang_text(n.get("description-lot"), ("bul",)) or _pick_lang_text(n.get("description-proc"), ("bul",)) or title_bg
        desc_en = _pick_lang_text(n.get("description-lot"), ("eng",)) or _pick_lang_text(n.get("description-proc"), ("eng",))

        buyer_name = _pick_lang_text(n.get("buyer-name"), ("bul", "eng")) or "Неизвестен възложител"
        buyer_city = _pick_lang_text(n.get("buyer-city"), ("bul", "eng"))
        nuts_list = n.get("buyer-country-sub")
        nuts_code = nuts_list[0] if isinstance(nuts_list, list) and nuts_list else None

        oblast_code, oblast_bg, oblast_en = resolve_oblast(nuts_code, buyer_name, buyer_city, title_bg)
        municipality = extract_municipality(buyer_name, buyer_city, oblast_bg)
        gov_level = classify_governance_level(buyer_name)

        cpv_list = n.get("classification-cpv")
        cpv_code = str(cpv_list[0]) if isinstance(cpv_list, list) and cpv_list else "45000000"
        work_cat = classify_work_category(cpv_code, title_bg, desc_bg)

        raw_ntype = n.get("notice-type", "can-standard")
        if "modif" in raw_ntype:
            notice_type = "modification"
        elif raw_ntype.startswith("can"):
            notice_type = "award"
        else:
            notice_type = "tender"

        proc_type = n.get("procedure-type") or "open"
        winner_name = _pick_lang_text(n.get("winner-name"), ("bul", "eng"))
        winner_city = _pick_lang_text(n.get("winner-city"), ("bul", "eng"))

        est_eur = _to_eur(n.get("estimated-value-proc"), n.get("estimated-value-cur-proc"))
        tot_eur = _to_eur(n.get("total-value"), n.get("total-value-cur"))
        tend_eur = _to_eur(n.get("tender-value"), n.get("tender-value-cur"))

        if notice_type in ("award", "modification"):
            awarded_eur = tend_eur or tot_eur
            # Never derive the estimate from total-value: in award notices it is the awarded total,
            # which would make every contract look like a 100% ceiling match.
        else:
            awarded_eur = None
            if est_eur is None:
                est_eur = tot_eur

        effective_eur = awarded_eur or est_eur or 0.0
        effective_bgn = round(effective_eur * BGN_PER_EUR, 2)

        orig_cur_raw = n.get("total-value-cur") or n.get("estimated-value-cur-proc") or "EUR"
        orig_cur = orig_cur_raw[0] if isinstance(orig_cur_raw, list) and orig_cur_raw else str(orig_cur_raw)

        bids_count, sme_bids = _extract_bids(n)

        pub_date_raw = n.get("publication-date")
        pub_date = str(pub_date_raw)[:10] if pub_date_raw else None

        dl_raw = n.get("deadline-receipt-tender-date-lot")
        dl_str = str(dl_raw[0])[:10] if isinstance(dl_raw, list) and dl_raw else None

        doc_urls = n.get("document-url-lot") or n.get("submission-url-lot")
        eop_url = doc_urls[0] if isinstance(doc_urls, list) and doc_urls else None
        bp_urls = n.get("buyer-profile")
        bp_url = bp_urls[0] if isinstance(bp_urls, list) and bp_urls else None
        if not eop_url and bp_url and "app.eop.bg" in bp_url:
            eop_url = bp_url

        ted_url = f"https://ted.europa.eu/bg/notice/-/detail/{pub_num}"
        mod_reason = _pick_lang_text(n.get("modification-reason-description"), ("bul", "eng"))

        existing = db.query(PublicWorksProject).filter(PublicWorksProject.external_id == ext_id).first()
        proj = existing or PublicWorksProject(external_id=ext_id)

        proj.source = "CAIS_EOP_TED"
        proj.eop_url = eop_url
        proj.ted_url = ted_url
        proj.buyer_profile_url = bp_url
        proj.title_bg = title_bg
        proj.title_en = title_en
        proj.description_bg = desc_bg
        proj.description_en = desc_en
        proj.governance_level = gov_level
        proj.oblast_code = oblast_code
        proj.oblast_name_bg = oblast_bg
        proj.oblast_name_en = oblast_en
        proj.municipality = municipality
        if proj.latitude is None or proj.longitude is None:
            proj.latitude, proj.longitude = resolve_project_gps(oblast_code, municipality, buyer_name, title_bg, ext_id)
        proj.buyer_name = buyer_name
        proj.winner_name = winner_name
        proj.winner_city = winner_city
        proj.cpv_code = cpv_code
        proj.work_category = work_cat
        proj.notice_type = notice_type
        proj.procedure_type = proc_type
        proj.estimated_value_eur = est_eur
        proj.awarded_value_eur = awarded_eur
        proj.effective_value_eur = effective_eur
        proj.effective_value_bgn = effective_bgn
        proj.original_currency = orig_cur
        proj.bids_count = bids_count
        proj.sme_bids_count = sme_bids
        proj.publication_date = pub_date
        proj.deadline_date = dl_str
        proj.modification_reason = mod_reason

        evaluate_project_fraud_and_sanity(proj)

        if not existing:
            db.add(proj)
            inserted += 1
        else:
            updated += 1

    db.commit()
    return inserted, updated
