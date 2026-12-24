from typing import Any, Dict, List, Optional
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


def _val_to_eur(value_obj: Optional[Dict[str, Any]]) -> Optional[float]:
    if not isinstance(value_obj, dict):
        return None
    amt = value_obj.get("amount")
    if amt is None:
        return None
    try:
        val = float(amt)
    except (TypeError, ValueError):
        return None
    if val <= 0:
        return None
    cur = str(value_obj.get("currency", "BGN")).upper()
    return round(val / BGN_PER_EUR, 2) if cur == "BGN" else round(val, 2)


def ingest_cais_eop_ocds_payload(db: Session, payload: Dict[str, Any]) -> Dict[str, int]:
    """
    Ingest standard Open Contracting Data Standard (OCDS) JSON packages exported
    from CAIS EOP / AOP (aop.bg / data.egov.bg).
    Supports both Release Packages (`{"releases": [...]}`) and Record Packages (`{"records": [...]}`).
    """
    releases: List[Dict[str, Any]] = []
    if "releases" in payload and isinstance(payload["releases"], list):
        releases = payload["releases"]
    elif "records" in payload and isinstance(payload["records"], list):
        for rec in payload["records"]:
            if isinstance(rec, dict):
                if "compiledRelease" in rec:
                    releases.append(rec["compiledRelease"])
                elif "releases" in rec and isinstance(rec["releases"], list) and rec["releases"]:
                    releases.append(rec["releases"][-1])
    elif "ocid" in payload:
        releases = [payload]

    inserted = 0
    updated = 0

    for rel in releases:
        ocid = rel.get("ocid") or rel.get("id")
        if not ocid:
            continue

        tender = rel.get("tender") or {}
        buyer = rel.get("buyer") or tender.get("procuringEntity") or {}
        parties = rel.get("parties") or []
        awards = rel.get("awards") or []
        contracts = rel.get("contracts") or []
        bids_section = (rel.get("bids") or {}).get("details") or []

        # Resolve buyer details from parties if available
        buyer_name = buyer.get("name") or "Неизвестен възложител"
        buyer_city = None
        nuts_code = None
        for p in parties:
            roles = p.get("roles") or []
            if "buyer" in roles or "procuringEntity" in roles:
                buyer_name = p.get("name") or buyer_name
                addr = p.get("address") or {}
                buyer_city = addr.get("locality") or addr.get("region")
                nuts_code = addr.get("region") if str(addr.get("region", "")).startswith("BG") else None

        title_bg = tender.get("title") or "Обществена поръчка (ЦАИС ЕОП OCDS)"
        desc_bg = tender.get("description") or title_bg

        # Filter or tag CPV
        cls_obj = tender.get("classification") or {}
        cpv_code = str(cls_obj.get("id") or "45000000")

        oblast_code, oblast_bg, oblast_en = resolve_oblast(nuts_code, buyer_name, buyer_city, title_bg)
        municipality = extract_municipality(buyer_name, buyer_city, oblast_bg)
        gov_level = classify_governance_level(buyer_name)
        work_cat = classify_work_category(cpv_code, title_bg, desc_bg)

        est_eur = _val_to_eur(tender.get("value"))
        awarded_eur = None
        winner_name = None
        winner_city = None
        winner_uic = None

        if awards:
            aw = awards[0]
            awarded_eur = _val_to_eur(aw.get("value"))
            suppliers = aw.get("suppliers") or []
            if suppliers:
                sup = suppliers[0]
                winner_name = sup.get("name")
                ident = sup.get("identifier") or {}
                winner_uic = ident.get("id") or sup.get("id")
                # Check parties for supplier city & UIC
                for p in parties:
                    if "supplier" in (p.get("roles") or []) and (p.get("name") == winner_name or p.get("id") == sup.get("id")):
                        winner_city = (p.get("address") or {}).get("locality")
                        winner_uic = (p.get("identifier") or {}).get("id") or winner_uic

        if contracts and not awarded_eur:
            awarded_eur = _val_to_eur(contracts[0].get("value"))

        effective_eur = awarded_eur or est_eur or 0.0
        effective_bgn = round(effective_eur * BGN_PER_EUR, 2)
        orig_cur = str((tender.get("value") or {}).get("currency") or "BGN").upper()

        bids_count = len(bids_section) if bids_section else None
        stats = (rel.get("bids") or {}).get("statistics") or []
        for st in stats:
            if st.get("measure") in ("bids", "validBids") and st.get("value") is not None:
                try:
                    bids_count = int(st["value"])
                except (TypeError, ValueError):
                    pass

        proc_type = tender.get("procurementMethod") or "open"
        notice_type = "award" if (awards or contracts) else "tender"
        pub_date = str(rel.get("date") or (tender.get("tenderPeriod") or {}).get("startDate") or "")[:10] or None
        dl_date = str((tender.get("tenderPeriod") or {}).get("endDate") or "")[:10] or None

        docs = tender.get("documents") or []
        eop_url = docs[0].get("url") if docs and docs[0].get("url") else None

        ext_id = f"OCDS-{ocid}"
        existing = db.query(PublicWorksProject).filter(PublicWorksProject.external_id == ext_id).first()
        proj = existing or PublicWorksProject(external_id=ext_id)

        proj.source = "CAIS_EOP_OCDS"
        proj.eop_url = eop_url
        proj.title_bg = title_bg
        proj.description_bg = desc_bg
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
        proj.winner_uic = str(winner_uic) if winner_uic else None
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
        proj.publication_date = pub_date
        proj.deadline_date = dl_date

        evaluate_project_fraud_and_sanity(proj)

        if not existing:
            db.add(proj)
            inserted += 1
        else:
            updated += 1

    db.commit()
    recompute_buyer_winner_concentration(db)
    return {"inserted": inserted, "updated": updated, "processed": len(releases)}
