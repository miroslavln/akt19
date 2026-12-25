"""
Forensic Procurement Investigations Engine for Akt 19.

Implements three investigative layers on Bulgarian public-works data:
  1. Consortium (ДЗЗД) Unmasking & Corporate Group Network
  2. Official Bulgarian Commercial Register (Търговски регистър / portal.registryagency.bg)
     & EU VIES VAT cross-check by 9-digit ЕИК (UIC)
  3. Automated Investigative Briefings (`forensics.json`) covering:
       - Captured Authorities (`Завладени възложители`)
       - 99.5%–100% Ceiling-Price Snipers (`Снайперисти по тавана`)
       - Unmasked Consortiums & Corporate Groups (`Разкрити ДЗЗД и групи`)
       - The "Инженеринг" Design-Build Loophole (`Капанът „Инженеринг“`)
       - Commercial Register Capacity Anomalies, Direct No-Call Awards & Annex Chains
"""

from __future__ import annotations

import html
import json
import re
import ssl
import time
import urllib.error
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy.orm import Session

from ..models import PublicWorksProject
from .fraud_sanity_engine import _finalize_project_scoring
from .officials import resolve_official
from .ted_eop_sync import clean_bg_uic, is_dzzd_entity

BGN_PER_EUR = 1.95583
REGISTRY_CACHE_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "registry_cache.json"
REGISTRY_SEED_PATH = Path(__file__).resolve().parent.parent.parent.parent / "content" / "registry_seed.json"

_LEGAL_FORM_SHORT: List[Tuple[str, str]] = [
    ("еднолично дружество с ограничена отговорност", "ЕООД"),
    ("дружество с ограничена отговорност", "ООД"),
    ("еднолично акционерно дружество", "ЕАД"),
    ("акционерно дружество", "АД"),
    ("събирателно дружество", "СД"),
    ("командитно дружество с акции", "КДА"),
    ("командитно дружество", "КД"),
    ("едноличен търговец", "ЕТ"),
    ("клон на чуждестранен търговец", "КЧТ"),
    ("кооперация", "КООП"),
]

_CORP_SUFFIX_CLEAN_RE = re.compile(
    r"""[\s"„“'«»()-]+|\b(ЕООД|ООД|ЕАД|АД|СД|КД|КДА|ЕТ|EOOD|OOD|EAD|AD)\b""",
    re.IGNORECASE,
)


def _safe_id(external_id: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", external_id)


def _spend_val(p: PublicWorksProject) -> float:
    v = p.effective_value_eur or 0.0
    if p.notice_type == "modification" or v > 2_000_000_000 or v <= 0:
        return 0.0
    return v


def normalize_company_key(name: str, uic: Optional[str] = None) -> str:
    if uic:
        c = clean_bg_uic(uic)
        if c:
            return f"UIC:{c}"
    raw = (name or "").upper()
    raw = raw.replace("„", " ").replace("“", " ").replace('"', " ").replace("'", " ")
    cleaned = re.sub(r"\s+", " ", _CORP_SUFFIX_CLEAN_RE.sub(" ", raw)).strip()
    return f"NAME:{cleaned or raw.strip()}"


def _strip_html(raw_html: str) -> str:
    txt = re.sub(r"<br\s*/?>|</p>|</div>|</li>", "\n", raw_html or "", flags=re.IGNORECASE)
    txt = re.sub(r"<[^>]+>", "", txt)
    return html.unescape(txt).strip()


def _build_ssl_ctx() -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    try:
        ctx.set_ciphers("DEFAULT:@SECLEVEL=1")
    except Exception:
        pass
    return ctx


def _fetch_cr_deed(uic: str, ctx: ssl.SSLContext) -> Optional[Dict[str, Any]]:
    """Fetch official Bulgarian Commercial Register deed JSON for a 9-digit ЕИК."""
    url = f"https://portal.registryagency.bg/CR/api/Deeds/{uic}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; Akt19ForensicAudit/1.0)",
            "Accept": "application/json",
        },
    )
    try:
        raw = ""
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=9.0, context=ctx) as resp:
                    if resp.status == 200:
                        raw = resp.read().decode("utf-8", errors="replace").strip()
                        break
            except urllib.error.HTTPError as he:
                if he.code == 429 and attempt < 2:
                    time.sleep(2.2 * (attempt + 1))
                    continue
                return None
            except Exception:
                if attempt == 2:
                    return None
                time.sleep(0.8)
        if not raw or not raw.startswith("{"):
            return None
        deed = json.loads(raw)
    except Exception:
        return None

    if not deed or not deed.get("uic"):
        return None

    company_name = (deed.get("companyName") or "").strip()
    legal_form_full = ""
    legal_form_short = ""
    founded_date: Optional[str] = None
    founded_year: Optional[int] = None
    capital_eur: Optional[float] = None
    seat_city: Optional[str] = None
    nace_bg: Optional[str] = None
    managers: List[str] = []
    owners: List[str] = []
    fin_years: List[int] = []

    for sec in deed.get("sections", []):
        for sd in sec.get("subDeeds", []):
            # Only inspect the main company deed (subUICType == 1), not regional branches
            if sd.get("subUICType") not in (1, "1", None):
                continue
            for gr in sd.get("groups", []):
                for fl in gr.get("fields", []):
                    code = fl.get("nameCode") or ""
                    txt = _strip_html(fl.get("htmlData") or "")
                    min_dt = fl.get("recordMinActionDate") or fl.get("fieldActionDate") or fl.get("fieldEntryDate")

                    if code == "CR_F_1_L":
                        # Check pre-2008 court registration year ("Фирмено дело: 133/2002")
                        m_case = re.search(r"Фирмено дело:\s*\d+\s*/\s*((?:19|20)\d{2})", txt)
                        if m_case:
                            yr = int(m_case.group(1))
                            if 1989 <= yr <= 2030:
                                founded_year = yr
                                founded_date = f"{yr}-01-01"
                        if min_dt and not founded_date:
                            dt_s = str(min_dt)[:10]
                            if re.match(r"^(?:19|20)\d{2}-\d{2}-\d{2}$", dt_s):
                                founded_date = dt_s
                                founded_year = int(dt_s[:4])

                    elif code == "CR_F_2_L" and txt:
                        company_name = txt.splitlines()[0].strip()
                        if min_dt and not founded_date:
                            dt_s = str(min_dt)[:10]
                            if re.match(r"^(?:19|20)\d{2}-\d{2}-\d{2}$", dt_s):
                                founded_date = dt_s
                                founded_year = int(dt_s[:4])

                    elif code == "CR_F_3_L" and txt:
                        legal_form_full = txt.splitlines()[0].strip()
                        low = legal_form_full.lower()
                        for pat, abbr in _LEGAL_FORM_SHORT:
                            if pat in low:
                                legal_form_short = abbr
                                break

                    elif code == "CR_F_5_L" and txt:
                        m_city = re.search(r"Населено място:\s*([^\n,]+)", txt)
                        if m_city:
                            seat_city = m_city.group(1).strip()

                    elif code == "CR_F_6a_L" and txt:
                        nace_bg = " · ".join(line.strip() for line in txt.splitlines() if line.strip())[:140]

                    elif code in ("CR_F_7_L", "CR_F_10_L", "CR_F_12_L") and txt:
                        for line in txt.splitlines():
                            cleaned_line = re.sub(r"^Дата на изтичане на мандата:\s*[\d.]+\s*г\.?\s*", "", line, flags=re.IGNORECASE)
                            person = cleaned_line.split(",")[0].strip().rstrip(".")
                            if (
                                person
                                and len(person) > 4
                                and not any(
                                    k in person.lower()
                                    for k in ("държава:", "област:", "община:", "населено", "мандат", "начин:", "заличено")
                                )
                                and person not in managers
                            ):
                                managers.append(person)

                    elif code in ("CR_F_23_L", "CR_F_19_L") and txt:
                        for line in txt.splitlines():
                            person = line.split(",")[0].strip().rstrip(".")
                            if (
                                person
                                and len(person) > 4
                                and not any(
                                    k in person.lower()
                                    for k in ("държава:", "област:", "община:", "населено", "размер", "заличено")
                                )
                                and person not in owners
                            ):
                                owners.append(person)

                    elif code in ("CR_F_31_L", "CR_F_32_L") and txt:
                        # Example: "22000.00 €" or "5000.00 лв." or "2 лв."
                        num_m = re.search(r"([\d\s.,]+)\s*(€|EUR|лв|BGN)", txt, re.IGNORECASE)
                        if num_m:
                            raw_num = num_m.group(1).replace(" ", "").replace("\u00a0", "")
                            if "," in raw_num and "." in raw_num:
                                raw_num = raw_num.replace(",", "")
                            elif "," in raw_num:
                                raw_num = raw_num.replace(",", ".")
                            try:
                                amt = float(raw_num)
                                cur = num_m.group(2).upper()
                                eur_amt = round(amt / BGN_PER_EUR, 2) if cur in ("ЛВ", "BGN") else round(amt, 2)
                                if eur_amt >= 0 and (capital_eur is None or code == "CR_F_31_L"):
                                    capital_eur = eur_amt
                            except ValueError:
                                pass

                    elif code == "CR_F_1001_L" and txt:
                        for ym in re.findall(r"Година:\s*((?:20)\d{2})", txt):
                            fin_years.append(int(ym))

    return {
        "uic": uic,
        "source": "commercial_register",
        "name": company_name,
        "legal_form": legal_form_short or legal_form_full or None,
        "deed_status": deed.get("deedStatus"),
        "founded_date": founded_date,
        "founded_year": founded_year,
        "capital_eur": capital_eur,
        "seat_city": seat_city,
        "nace_bg": nace_bg,
        "managers": managers[:4],
        "owners": owners[:4],
        "latest_fin_report_year": max(fin_years) if fin_years else None,
    }


def _fetch_vies_vat(uic: str, ctx: ssl.SSLContext) -> Optional[Dict[str, Any]]:
    """Check EU VIES VAT validity & registered address for BG<9-digit-UIC>."""
    url = f"https://ec.europa.eu/taxation_customs/vies/rest-api/ms/BG/vat/{uic}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=6.0, context=ctx) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
            if data.get("userError") in ("VALID", "INVALID"):
                return {
                    "vat_valid": bool(data.get("isValid")),
                    "vies_name": data.get("name") if data.get("name") != "---" else None,
                    "vies_address": data.get("address") if data.get("address") != "---" else None,
                }
    except Exception:
        return None
    return None


def enrich_single_uic(uic: str, ctx: ssl.SSLContext) -> Dict[str, Any]:
    cr = _fetch_cr_deed(uic, ctx)
    vies = _fetch_vies_vat(uic, ctx)
    base: Dict[str, Any] = cr or {"uic": uic, "source": "vies_only" if vies else "unverified"}
    if vies:
        base["vat_valid"] = vies["vat_valid"]
        if not base.get("name") and vies.get("vies_name"):
            base["name"] = vies["vies_name"]
        if not base.get("seat_city") and vies.get("vies_address"):
            m = re.search(r"(?:гр\.|с\.)\s*([А-Яа-яA-Za-z -]+)", vies["vies_address"])
            if m:
                base["seat_city"] = m.group(1).strip()
    return base


def load_or_fetch_registry_profiles(
    uics_to_check: List[str],
    max_vies: int = 240,
    max_cr: int = 45,
) -> Dict[str, Dict[str, Any]]:
    """
    Two-tier official enrichment:
      1. Fast concurrent EU VIES VAT + address verification for up to `max_vies` 9-digit ЕИКs (~5s).
      2. Rate-paced Bulgarian Commercial Register (`portal.registryagency.bg/CR/api/Deeds/<uic>`)
         deep deed lookup (founding year, capital €, owners, directors) for up to `max_cr` uncached
         highest-value / highest-risk contractors (~0.55s spacing to avoid HTTP 429).
    """
    cache: Dict[str, Dict[str, Any]] = {}
    for src_path in (REGISTRY_SEED_PATH, REGISTRY_CACHE_PATH):
        if src_path.exists():
            try:
                raw_cache = json.loads(src_path.read_text(encoding="utf-8"))
                for k, v in raw_cache.items():
                    if not isinstance(v, dict):
                        continue
                    if v.get("managers"):
                        cleaned_mgrs = []
                        for m in v["managers"]:
                            if "заличено" in m.lower():
                                continue
                            cm = re.sub(r"^Дата на изтичане на мандата:\s*[\d.]+\s*г\.?\s*", "", m, flags=re.IGNORECASE).strip()
                            if cm and cm not in cleaned_mgrs:
                                cleaned_mgrs.append(cm)
                        v["managers"] = cleaned_mgrs
                    if v.get("owners"):
                        v["owners"] = [o for o in v["owners"] if "заличено" not in o.lower()]
                    # Prefer commercial_register entry over vies_only entry
                    if k not in cache or v.get("source") == "commercial_register":
                        cache[k] = v
            except Exception:
                pass

    if max_vies <= 0 and max_cr <= 0:
        return cache

    ctx = _build_ssl_ctx()
    changed = False

    # Step 1: Fast VIES pass for any UIC missing VIES check
    need_vies = [u for u in uics_to_check[:max_vies] if u and "vat_valid" not in cache.get(u, {})]
    if need_vies:
        print(f"[forensics] checking {len(need_vies)} ЕИКs against EU VIES VAT registry...")
        with ThreadPoolExecutor(max_workers=8) as pool:
            futs = {pool.submit(_fetch_vies_vat, u, ctx): u for u in need_vies}
            for fut in as_completed(futs):
                u = futs[fut]
                try:
                    vies = fut.result()
                    if vies:
                        cur = cache.get(u) or {"uic": u, "source": "vies_only"}
                        cur["vat_valid"] = vies["vat_valid"]
                        if not cur.get("name") and vies.get("vies_name"):
                            cur["name"] = vies["vies_name"]
                        if not cur.get("seat_city") and vies.get("vies_address"):
                            m = re.search(r"(?:гр\.|с\.)\s*([А-Яа-яA-Za-z -]+)", vies["vies_address"])
                            if m:
                                cur["seat_city"] = m.group(1).strip()
                        cache[u] = cur
                        changed = True
                except Exception:
                    pass

    # Step 2: Polite rate-paced Bulgarian Commercial Register deed pass for top `max_cr` UICs
    need_cr = [
        u
        for u in uics_to_check[:max_cr]
        if u and cache.get(u, {}).get("source") != "commercial_register" and not u.startswith(("805",))
    ]
    if need_cr:
        print(f"[forensics] fetching {len(need_cr)} deep deeds from Търговски регистър (rate-paced)...")
        ok_cr = 0
        for idx, u in enumerate(need_cr):
            cr = _fetch_cr_deed(u, ctx)
            if cr:
                prev = cache.get(u) or {}
                if "vat_valid" in prev:
                    cr["vat_valid"] = prev["vat_valid"]
                cache[u] = cr
                ok_cr += 1
                changed = True
            if idx + 1 < len(need_cr):
                time.sleep(0.55)
        print(f"[forensics] Commercial Register deeds enriched: {ok_cr}/{len(need_cr)}")

    if changed:
        REGISTRY_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        try:
            REGISTRY_CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass

    return cache


def extract_project_member_firms(p: PublicWorksProject) -> List[Dict[str, Any]]:
    """
    Return the list of real underlying companies on a contract (unmasking ДЗЗД consortiums).
    Falls back to winner_name / winner_uic when consortium_members_json is empty (e.g. OCDS).
    """
    raw_members: List[Dict[str, Any]] = []
    try:
        raw_members = json.loads(p.consortium_members_json or "[]")
    except Exception:
        raw_members = []

    if not raw_members and p.winner_name:
        u = clean_bg_uic(p.winner_uic)
        dzzd = is_dzzd_entity(p.winner_name, u)
        raw_members = [{"name": p.winner_name, "uic": u, "is_dzzd": dzzd, "size": None}]

    real_firms = [m for m in raw_members if not m.get("is_dzzd")]
    # If only a DZZD shell was published without member names, still return it so the award isn't lost
    return real_firms if real_firms else raw_members


def run_forensic_enrichment_and_scoring(db: Session, skip_network: bool = False) -> Dict[str, Dict[str, Any]]:
    """
    1. Rank contractor ЕИКs by awarded public-works EUR & risk, fetch Commercial Register + VIES profiles.
    2. Attach enriched `contractor_meta_json` and `consortium_members_json` to every contract.
    3. Recompute UNMASKED Buyer -> Contractor concentration (catching repeat winners hiding in ДЗЗДs).
    4. Flag Commercial Register capacity/shell anomalies (`CAPACITY_CAPITAL_AGE_ANOMALY`).
    """
    projects = db.query(PublicWorksProject).all()

    # Collect and prioritize Commercial Register company UICs by total contract value
    uic_spend: Dict[str, float] = defaultdict(float)
    for p in projects:
        val = _spend_val(p)
        for m in extract_project_member_firms(p):
            u = clean_bg_uic(m.get("uic"))
            if u and not m.get("is_dzzd"):
                uic_spend[u] += max(val, 50_000.0 if (p.risk_score or 0) >= 40 else 10_000.0)
        if p.winner_uic:
            u0 = clean_bg_uic(p.winner_uic)
            if u0 and not is_dzzd_entity(p.winner_name or "", u0):
                uic_spend[u0] += max(val, 10_000.0)

    # Boost micro-enterprise / VAT-missing / high-risk solo contractors into top CR lookup queue
    for p in projects:
        val = _spend_val(p)
        if val >= 350_000:
            for m in extract_project_member_firms(p):
                u = clean_bg_uic(m.get("uic"))
                if u and not m.get("is_dzzd") and m.get("size") == "micro":
                    uic_spend[u] += 25_000_000.0

    ranked_uics = [u for u, _ in sorted(uic_spend.items(), key=lambda kv: kv[1], reverse=True)]
    registry = load_or_fetch_registry_profiles(
        ranked_uics,
        max_vies=0 if skip_network else 260,
        max_cr=0 if skip_network else 45,
    )

    # Build unmasked Buyer -> Underlying Firm totals (excluding modifications & >€2B typos)
    buyer_totals: Dict[str, Tuple[int, float]] = {}
    pair_stats: Dict[Tuple[str, str], Dict[str, Any]] = {}

    for p in projects:
        if not p.buyer_name or not p.winner_name or p.notice_type == "modification":
            continue
        val = _spend_val(p)
        b_key = p.buyer_name.strip().upper()
        b_cnt, b_val = buyer_totals.get(b_key, (0, 0.0))
        buyer_totals[b_key] = (b_cnt + 1, b_val + val)

        firms = extract_project_member_firms(p)
        seen_fkeys: Set[str] = set()
        for fm in firms:
            u = clean_bg_uic(fm.get("uic"))
            reg = registry.get(u) if u else None
            canonical_name = (
                f"{reg['name']} {reg['legal_form']}".strip()
                if reg and reg.get("name") and reg.get("legal_form")
                else (reg.get("name") if reg and reg.get("name") else fm.get("name") or p.winner_name)
            )
            fkey = normalize_company_key(canonical_name, u)
            if fkey in seen_fkeys:
                continue
            seen_fkeys.add(fkey)
            ps = pair_stats.get((b_key, fkey))
            if not ps:
                ps = {"count": 0, "eur": 0.0, "dzzd_count": 0, "name": canonical_name, "uic": u}
                pair_stats[(b_key, fkey)] = ps
            ps["count"] += 1
            ps["eur"] += val
            if p.is_consortium:
                ps["dzzd_count"] += 1

    # Enrich each project with registry metadata, unmasked concentration, and capacity checks
    for p in projects:
        raw_members: List[Dict[str, Any]] = []
        try:
            raw_members = json.loads(p.consortium_members_json or "[]")
        except Exception:
            raw_members = []
        if not raw_members and p.winner_name:
            u0 = clean_bg_uic(p.winner_uic)
            raw_members = [{"name": p.winner_name, "uic": u0, "is_dzzd": is_dzzd_entity(p.winner_name, u0), "size": None}]

        enriched_members: List[Dict[str, Any]] = []
        for m in raw_members:
            u = clean_bg_uic(m.get("uic"))
            reg = registry.get(u) if u else None
            item = dict(m)
            item["uic"] = u
            if reg:
                item["founded_year"] = reg.get("founded_year")
                item["founded_date"] = reg.get("founded_date")
                item["capital_eur"] = reg.get("capital_eur")
                item["legal_form"] = reg.get("legal_form")
                item["seat_city"] = reg.get("seat_city")
                item["vat_valid"] = reg.get("vat_valid")
                item["owners"] = reg.get("owners") or []
                item["managers"] = reg.get("managers") or []
            enriched_members.append(item)

        p.consortium_members_json = json.dumps(enriched_members, ensure_ascii=False)

        real_enriched = [m for m in enriched_members if not m.get("is_dzzd")]
        primary_reg = None
        for m in real_enriched:
            if m.get("uic") and m["uic"] in registry:
                primary_reg = registry[m["uic"]]
                break
        if not primary_reg and p.winner_uic and clean_bg_uic(p.winner_uic) in registry:
            primary_reg = registry[clean_bg_uic(p.winner_uic)]  # type: ignore[index]

        if primary_reg:
            p.contractor_meta_json = json.dumps(primary_reg, ensure_ascii=False)
            if not p.winner_city and primary_reg.get("seat_city"):
                p.winner_city = primary_reg["seat_city"]

        flags: List[Dict[str, Any]] = [
            f
            for f in json.loads(p.flags_json or "[]")
            if f.get("code") not in ("BUYER_WINNER_CONCENTRATION", "CAPACITY_CAPITAL_AGE_ANOMALY")
        ]

        # A. Unmasked Buyer -> Contractor / Consortium Member Concentration
        if p.buyer_name and p.winner_name and p.notice_type != "modification":
            b_key = p.buyer_name.strip().upper()
            _, b_val = buyer_totals.get(b_key, (0, 0.0))
            best_ps = None
            for fm in extract_project_member_firms(p):
                u = clean_bg_uic(fm.get("uic"))
                reg = registry.get(u) if u else None
                cname = (
                    f"{reg['name']} {reg['legal_form']}".strip()
                    if reg and reg.get("name") and reg.get("legal_form")
                    else (reg.get("name") if reg and reg.get("name") else fm.get("name") or p.winner_name)
                )
                fkey = normalize_company_key(cname, u)
                ps = pair_stats.get((b_key, fkey))
                if ps and (best_ps is None or ps["eur"] > best_ps["eur"]):
                    best_ps = ps

            if best_ps and best_ps["count"] >= 2 and b_val > 0:
                share_pct = round((best_ps["eur"] / b_val) * 100.0, 1)
                if best_ps["count"] >= 3 or share_pct >= 60.0:
                    dzzd_note_bg = (
                        f" (вкл. {best_ps['dzzd_count']} чрез ДЗЗД/обединения)"
                        if best_ps["dzzd_count"] > 0
                        else ""
                    )
                    dzzd_note_en = (
                        f" (incl. {best_ps['dzzd_count']} via ДЗЗД consortiums)"
                        if best_ps["dzzd_count"] > 0
                        else ""
                    )
                    flags.append({
                        "code": "BUYER_WINNER_CONCENTRATION",
                        "severity": "critical" if (share_pct >= 75.0 and best_ps["count"] >= 3) else "high",
                        "points": 24 if (share_pct >= 75.0 and best_ps["count"] >= 3) else 20,
                        "title_bg": f"Концентрация на договори: {best_ps['count']} поръчки ({share_pct}% от бюджета на възложителя)",
                        "title_en": f"Contractor Concentration: {best_ps['count']} awards ({share_pct}% of authority's tracked spend)",
                        "detail_bg": (
                            f"Изпълнителят „{best_ps['name']}“"
                            + (f" (ЕИК {best_ps['uic']})" if best_ps.get("uic") else "")
                            + f" печели {best_ps['count']} наблюдавани поръчки{dzzd_note_bg} от „{p.buyer_name}“ "
                            f"за общо €{best_ps['eur']:,.0f} ({share_pct}% от проследения ресурс)."
                        ),
                        "detail_en": (
                            f"Contractor '{best_ps['name']}'"
                            + (f" (UIC {best_ps['uic']})" if best_ps.get("uic") else "")
                            + f" won {best_ps['count']} tracked awards{dzzd_note_en} from '{p.buyer_name}' "
                            f"totaling €{best_ps['eur']:,.0f} ({share_pct}% of monitored spend)."
                        ),
                    })

        # B. Commercial Register & EU VIES Capacity / Shell Anomaly Cross-Check
        val = _spend_val(p)
        if val >= 300_000 and real_enriched and p.notice_type == "award":
            anomaly_reasons_bg: List[str] = []
            anomaly_reasons_en: List[str] = []

            # Check age at contract publication date (only flag if ALL known real member firms are newly created,
            # or sole winner is < 24 months old)
            pub_dt = None
            if p.publication_date:
                try:
                    pub_dt = datetime.strptime(p.publication_date[:10], "%Y-%m-%d")
                except ValueError:
                    pub_dt = None

            known_ages: List[Tuple[str, int, str]] = []
            known_caps: List[Tuple[str, float, Optional[str]]] = []
            vat_Statuses: List[Tuple[str, bool, Optional[str]]] = []

            for m in real_enriched:
                f_dt_str = m.get("founded_date")
                if pub_dt and f_dt_str:
                    try:
                        f_dt = datetime.strptime(f_dt_str[:10], "%Y-%m-%d")
                        months = max(0, (pub_dt.year - f_dt.year) * 12 + (pub_dt.month - f_dt.month))
                        known_ages.append((m["name"], months, f_dt_str[:10]))
                    except ValueError:
                        pass
                if m.get("capital_eur") is not None:
                    known_caps.append((m["name"], float(m["capital_eur"]), m.get("size")))
                if m.get("vat_valid") is not None:
                    vat_Statuses.append((m["name"], bool(m["vat_valid"]), m.get("uic")))

            if known_ages and len(known_ages) == len(real_enriched):
                max_age = max(a[1] for a in known_ages)
                youngest = min(known_ages, key=lambda x: x[1])
                if max_age <= 24 and val >= 350_000:
                    anomaly_reasons_bg.append(
                        f"новоучредено дружество „{youngest[0]}“ ({max_age} мес. преди търга, вписано {youngest[2]}) печели договор за €{val:,.0f}"
                    )
                    anomaly_reasons_en.append(
                        f"newly incorporated firm '{youngest[0]}' ({max_age} months old at award, registered {youngest[2]}) won a €{val:,.0f} contract"
                    )

            if known_caps and len(known_caps) == len(real_enriched):
                max_cap = max(c[1] for c in known_caps)
                top_firm, cap_val, sz = max(known_caps, key=lambda x: x[1])
                if max_cap <= 250.0 and val >= 600_000:
                    sz_bg = " (микропредприятие)" if sz == "micro" else ""
                    sz_en = " (micro-enterprise)" if sz == "micro" else ""
                    anomaly_reasons_bg.append(
                        f"символичен вписан капитал от €{cap_val:,.0f}{sz_bg} в Търговския регистър за „{top_firm}“ спрямо договор за €{val:,.0f}"
                    )
                    anomaly_reasons_en.append(
                        f"minimal registered capital of €{cap_val:,.0f}{sz_en} in the Commercial Register for '{top_firm}' vs. a €{val:,.0f} public works award"
                    )

            if len(real_enriched) == 1 and real_enriched[0].get("size") == "micro" and val >= 1_000_000 and not anomaly_reasons_bg:
                anomaly_reasons_bg.append(
                    f"декларирано микропредприятие (<10 души персонал) „{real_enriched[0]['name']}“ печели самостоятелно СМР за €{val:,.0f}"
                )
                anomaly_reasons_en.append(
                    f"declared micro-enterprise (<10 staff) '{real_enriched[0]['name']}' won a €{val:,.0f} construction contract solo"
                )

            if vat_Statuses and all(not v[1] for v in vat_Statuses) and val >= 350_000:
                nm, _, u_code = vat_Statuses[0]
                anomaly_reasons_bg.append(
                    f"липсва активна ДДС регистрация във VIES за „{nm}“ (BG{u_code}) при договор за €{val:,.0f}"
                )
                anomaly_reasons_en.append(
                    f"no active EU VIES VAT registration found for '{nm}' (BG{u_code}) on a €{val:,.0f} contract"
                )

            if anomaly_reasons_bg:
                is_crit = val >= 1_500_000 or len(anomaly_reasons_bg) >= 2
                flags.append({
                    "code": "CAPACITY_CAPITAL_AGE_ANOMALY",
                    "severity": "critical" if is_crit else "high",
                    "points": 26 if is_crit else 20,
                    "title_bg": "Несъответствие между профил в Търговския регистър и мащаб на поръчката",
                    "title_en": "Commercial Register Profile & Capacity Mismatch",
                    "detail_bg": "Проверка по ЕИК установява: " + "; ".join(anomaly_reasons_bg) + ".",
                    "detail_en": "Official UIC registry cross-check found: " + "; ".join(anomaly_reasons_en) + ".",
                })

        metrics = json.loads(p.extracted_metrics_json or "{}")
        _finalize_project_scoring(p, flags, metrics)

    db.commit()
    return registry


def build_forensics_report(db: Session, registry: Optional[Dict[str, Dict[str, Any]]] = None) -> Dict[str, Any]:
    """
    Generate the complete editorial investigative dataset (`forensics.json`)
    powering the Forensics / Разследвания experience on akt19.com.
    """
    projects = db.query(PublicWorksProject).all()
    reg_map = registry or {}
    if not reg_map and REGISTRY_CACHE_PATH.exists():
        try:
            reg_map = json.loads(REGISTRY_CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            reg_map = {}

    # ── 1. Corporate Group & Unmasked Consortium Aggregation ──
    firms_agg: Dict[str, Dict[str, Any]] = {}
    authority_tot: Dict[str, Dict[str, Any]] = {}
    authority_firm: Dict[Tuple[str, str], Dict[str, Any]] = {}

    consortium_awards_count = 0
    consortium_eur = 0.0

    for p in projects:
        if p.notice_type == "modification":
            continue
        val = _spend_val(p)
        if val <= 0:
            continue

        if p.buyer_name:
            at = authority_tot.get(p.buyer_name)
            if not at:
                at = {
                    "buyer_name": p.buyer_name,
                    "governance_level": p.governance_level,
                    "oblast_code": p.oblast_code,
                    "oblast_bg": p.oblast_name_bg,
                    "oblast_en": p.oblast_name_en,
                    "municipality": p.municipality,
                    "total_awards": 0,
                    "total_eur": 0.0,
                    "single_bid_awards": 0,
                    "latest_date": p.publication_date,
                }
                authority_tot[p.buyer_name] = at
            if p.winner_name:
                at["total_awards"] += 1
                at["total_eur"] += val
                if p.bids_count == 1:
                    at["single_bid_awards"] += 1
                if p.publication_date and (not at["latest_date"] or p.publication_date > at["latest_date"]):
                    at["latest_date"] = p.publication_date

        if not p.winner_name:
            continue

        if p.is_consortium:
            consortium_awards_count += 1
            consortium_eur += val

        raw_members: List[Dict[str, Any]] = []
        try:
            raw_members = json.loads(p.consortium_members_json or "[]")
        except Exception:
            raw_members = []
        dzzd_names = [m["name"] for m in raw_members if m.get("is_dzzd") and m.get("name")]

        member_firms = extract_project_member_firms(p)
        resolved_keys_on_contract: List[Tuple[str, str, Optional[str]]] = []
        seen_fk: Set[str] = set()

        for fm in member_firms:
            u = clean_bg_uic(fm.get("uic"))
            reg = reg_map.get(u) if u else None
            disp_name = (
                f"{reg['name']} {reg['legal_form']}".strip()
                if reg and reg.get("name") and reg.get("legal_form")
                else (reg.get("name") if reg and reg.get("name") else (fm.get("name") or p.winner_name))
            )
            fk = normalize_company_key(disp_name, u)
            if fk in seen_fk:
                continue
            seen_fk.add(fk)
            resolved_keys_on_contract.append((fk, disp_name, u))

            fa = firms_agg.get(fk)
            if not fa:
                fa = {
                    "key": fk,
                    "uic": u,
                    "name": disp_name,
                    "legal_form": reg.get("legal_form") if reg else None,
                    "seat_city": (reg.get("seat_city") if reg else None) or p.winner_city,
                    "founded_year": reg.get("founded_year") if reg else None,
                    "capital_eur": reg.get("capital_eur") if reg else None,
                    "company_size": fm.get("size"),
                    "vat_valid": reg.get("vat_valid") if reg else None,
                    "owners": (reg.get("owners") or [])[:3] if reg else [],
                    "managers": (reg.get("managers") or [])[:3] if reg else [],
                    "total_awards": 0,
                    "direct_awards": 0,
                    "consortium_awards": 0,
                    "total_eur": 0.0,
                    "direct_eur": 0.0,
                    "consortium_eur": 0.0,
                    "single_bid_awards": 0,
                    "with_bids_awards": 0,
                    "consortium_aliases": set(),
                    "partners": defaultdict(lambda: {"name": "", "uic": None, "joint_awards": 0, "joint_eur": 0.0}),
                    "buyers": defaultdict(lambda: {"buyer_name": "", "awards": 0, "eur": 0.0}),
                    "contracts": [],
                }
                firms_agg[fk] = fa
            if not fa["company_size"] and fm.get("size"):
                fa["company_size"] = fm.get("size")

            fa["total_awards"] += 1
            fa["total_eur"] += val
            if p.is_consortium:
                fa["consortium_awards"] += 1
                fa["consortium_eur"] += val
                for dn in dzzd_names:
                    fa["consortium_aliases"].add(dn)
            else:
                fa["direct_awards"] += 1
                fa["direct_eur"] += val

            if p.bids_count and p.bids_count > 0:
                fa["with_bids_awards"] += 1
                if p.bids_count == 1:
                    fa["single_bid_awards"] += 1

            b_entry = fa["buyers"][p.buyer_name]
            b_entry["buyer_name"] = p.buyer_name
            b_entry["awards"] += 1
            b_entry["eur"] += val

            fa["contracts"].append({
                "external_id": p.external_id,
                "file": _safe_id(p.external_id),
                "title_bg": p.title_bg[:130],
                "buyer_name": p.buyer_name,
                "value_eur": round(val),
                "risk_score": p.risk_score or 0,
                "via_dzzd": bool(p.is_consortium),
                "publication_date": p.publication_date,
            })

            # Track Buyer -> Firm capture
            af = authority_firm.get((p.buyer_name, fk))
            if not af:
                af = {
                    "buyer_name": p.buyer_name,
                    "firm_key": fk,
                    "firm_name": disp_name,
                    "firm_uic": u,
                    "awards": 0,
                    "via_consortium_count": 0,
                    "single_bid_awards": 0,
                    "eur": 0.0,
                    "contracts": [],
                }
                authority_firm[(p.buyer_name, fk)] = af
            af["awards"] += 1
            af["eur"] += val
            if p.is_consortium:
                af["via_consortium_count"] += 1
            if p.bids_count == 1:
                af["single_bid_awards"] += 1
            af["contracts"].append({
                "external_id": p.external_id,
                "file": _safe_id(p.external_id),
                "title_bg": p.title_bg[:125],
                "value_eur": round(val),
                "risk_score": p.risk_score or 0,
                "bids_count": p.bids_count,
                "publication_date": p.publication_date,
                "via_dzzd": bool(p.is_consortium),
            })

        # Co-bidding consortium partners graph
        if len(resolved_keys_on_contract) > 1:
            for fk_a, _, _ in resolved_keys_on_contract:
                for fk_b, nm_b, u_b in resolved_keys_on_contract:
                    if fk_a == fk_b:
                        continue
                    pe = firms_agg[fk_a]["partners"][fk_b]
                    pe["name"] = nm_b
                    pe["uic"] = u_b
                    pe["joint_awards"] += 1
                    pe["joint_eur"] += val

    # Serialize Top Captured Authorities
    captured_candidates: List[Dict[str, Any]] = []
    best_per_buyer: Dict[str, Dict[str, Any]] = {}
    for (bname, _), af in authority_firm.items():
        at = authority_tot.get(bname)
        if not at or at["total_eur"] < 1_200_000 or at["total_awards"] < 3:
            continue
        if af["awards"] < 3:
            continue
        share_pct = round((af["eur"] / at["total_eur"]) * 100.0, 1)
        if share_pct < 55.0:
            continue
        cur = best_per_buyer.get(bname)
        if not cur or af["eur"] > cur["contractor_eur"]:
            off = resolve_official(
                at["governance_level"],
                at["oblast_code"],
                at["municipality"],
                bname,
                at["latest_date"],
            )
            top_c = sorted(af["contracts"], key=lambda x: x["value_eur"], reverse=True)[:3]
            best_per_buyer[bname] = {
                "buyer_name": bname,
                "governance_level": at["governance_level"],
                "oblast_code": at["oblast_code"],
                "oblast_bg": at["oblast_bg"],
                "oblast_en": at["oblast_en"],
                "dominant_contractor": af["firm_name"],
                "dominant_uic": af["firm_uic"],
                "contractor_awards": af["awards"],
                "total_authority_awards": at["total_awards"],
                "via_consortium_count": af["via_consortium_count"],
                "single_bid_awards": af["single_bid_awards"],
                "contractor_eur": round(af["eur"]),
                "authority_total_eur": round(at["total_eur"]),
                "share_pct": share_pct,
                "official_bg": off["name_bg"] if off else None,
                "official_en": off["name_en"] if off else None,
                "official_role": off["role"] if off else None,
                "sample_contracts": top_c,
            }

    captured_candidates = sorted(
        best_per_buyer.values(),
        key=lambda x: (x["share_pct"] >= 70.0, x["contractor_eur"], x["contractor_awards"]),
        reverse=True,
    )

    # Serialize Top Unmasked Corporate Groups & Consortiums
    unmasked_groups: List[Dict[str, Any]] = []
    sorted_firms = sorted(
        firms_agg.values(),
        key=lambda f: (f["total_eur"], f["consortium_eur"], f["total_awards"]),
        reverse=True,
    )
    for fa in sorted_firms[:24]:
        top_partners = sorted(fa["partners"].values(), key=lambda x: (x["joint_awards"], x["joint_eur"]), reverse=True)[:4]
        for tp in top_partners:
            tp["joint_eur"] = round(tp["joint_eur"])
        top_buyers = sorted(fa["buyers"].values(), key=lambda x: x["eur"], reverse=True)[:3]
        for tb in top_buyers:
            tb["eur"] = round(tb["eur"])
        top_contracts = sorted(fa["contracts"], key=lambda x: x["value_eur"], reverse=True)[:3]
        sb_rate = round((fa["single_bid_awards"] / fa["with_bids_awards"]) * 100.0, 1) if fa["with_bids_awards"] else 0.0
        unmasked_groups.append({
            "uic": fa["uic"],
            "name": fa["name"],
            "legal_form": fa["legal_form"],
            "seat_city": fa["seat_city"],
            "founded_year": fa["founded_year"],
            "capital_eur": fa["capital_eur"],
            "company_size": fa["company_size"],
            "vat_valid": fa["vat_valid"],
            "owners": fa["owners"],
            "managers": fa["managers"],
            "total_awards": fa["total_awards"],
            "direct_awards": fa["direct_awards"],
            "consortium_awards": fa["consortium_awards"],
            "total_eur": round(fa["total_eur"]),
            "direct_eur": round(fa["direct_eur"]),
            "consortium_eur": round(fa["consortium_eur"]),
            "single_bid_rate_pct": sb_rate,
            "consortium_aliases": sorted(fa["consortium_aliases"])[:5],
            "co_partners": top_partners,
            "top_buyers": top_buyers,
            "top_contracts": top_contracts,
        })

    # ── 2. 99.5%–100% Ceiling-Price Snipers (Single Bidder + High Value) ──
    snipers_all: List[Dict[str, Any]] = []
    for p in projects:
        if p.notice_type != "award" or p.bids_count != 1:
            continue
        est = p.estimated_value_eur or 0.0
        awd = p.awarded_value_eur or 0.0
        if est < 500_000 or awd <= 0 or est > 2_000_000_000:
            continue
        pct = (awd / est) * 100.0
        gap = est - awd
        if 99.2 <= pct <= 100.0 and gap >= 0:
            snipers_all.append({
                "external_id": p.external_id,
                "file": _safe_id(p.external_id),
                "title_bg": p.title_bg[:135],
                "buyer_name": p.buyer_name,
                "oblast_bg": p.oblast_name_bg,
                "oblast_en": p.oblast_name_en,
                "winner_name": p.winner_name,
                "winner_uic": p.winner_uic,
                "estimated_eur": round(est, 2),
                "awarded_eur": round(awd, 2),
                "gap_eur": round(gap, 2),
                "match_pct": round(pct, 3),
                "risk_score": p.risk_score or 0,
                "publication_date": p.publication_date,
            })

    # Prefer non-zero micro-discounts (e.g. 99.80%–99.995%) first, then largest contract value
    snipers_sorted = sorted(
        snipers_all,
        key=lambda x: (1 if 0 < x["gap_eur"] <= 75_000 else 0, x["match_pct"], x["awarded_eur"]),
        reverse=True,
    )

    # ── 3. The "Инженеринг" Design-Build + Self-Supervision Loophole ──
    eng_cases: List[Dict[str, Any]] = []
    eng_total_eur = 0.0
    eng_single_count = 0
    eng_with_bids = 0
    eng_pcts: List[float] = []

    for p in projects:
        if p.notice_type == "modification":
            continue
        val = _spend_val(p)
        if val <= 0:
            continue
        txt_l = f"{p.title_bg or ''} {p.description_bg or ''}".lower()
        if "инженеринг" in txt_l and any(k in txt_l for k in ["проектиране", "смр", "строител", "авторски надзор"]):
            eng_total_eur += val
            if p.bids_count and p.bids_count > 0:
                eng_with_bids += 1
                if p.bids_count == 1:
                    eng_single_count += 1
            pct = None
            if p.estimated_value_eur and p.awarded_value_eur and p.estimated_value_eur > 0:
                raw_pct = round((p.awarded_value_eur / p.estimated_value_eur) * 100.0, 2)
                if 60.0 <= raw_pct <= 105.0 and not (abs(raw_pct - 100.0) < 0.01 and p.bids_count != 1):
                    pct = raw_pct
                    eng_pcts.append(raw_pct)
            has_sup = "авторски надзор" in txt_l
            if val >= 400_000 and ((p.risk_score or 0) >= 40 or p.bids_count == 1 or has_sup):
                eng_cases.append({
                    "external_id": p.external_id,
                    "file": _safe_id(p.external_id),
                    "title_bg": p.title_bg[:135],
                    "buyer_name": p.buyer_name,
                    "oblast_bg": p.oblast_name_bg,
                    "oblast_en": p.oblast_name_en,
                    "winner_name": p.winner_name,
                    "winner_uic": p.winner_uic,
                    "value_eur": round(val),
                    "match_pct": pct,
                    "bids_count": p.bids_count,
                    "has_author_supervision": has_sup,
                    "risk_score": p.risk_score or 0,
                    "publication_date": p.publication_date,
                })

    eng_cases_sorted = sorted(
        eng_cases,
        key=lambda x: (x["bids_count"] == 1, x["has_author_supervision"], x["value_eur"]),
        reverse=True,
    )

    # ── 4. Commercial Register Capacity Anomalies, Direct No-Call Awards & Annex Clusters ──
    capacity_anomalies: List[Dict[str, Any]] = []
    direct_awards: List[Dict[str, Any]] = []
    annex_groups: Dict[Tuple[str, str], Dict[str, Any]] = {}

    for p in projects:
        flags = json.loads(p.flags_json or "[]")
        cap_flag = next((f for f in flags if f.get("code") == "CAPACITY_CAPITAL_AGE_ANOMALY"), None)
        if cap_flag:
            meta = json.loads(p.contractor_meta_json or "{}")
            members = json.loads(p.consortium_members_json or "[]")
            real_m = [m for m in members if not m.get("is_dzzd")]
            m0 = real_m[0] if real_m else {}
            capacity_anomalies.append({
                "external_id": p.external_id,
                "file": _safe_id(p.external_id),
                "title_bg": p.title_bg[:135],
                "buyer_name": p.buyer_name,
                "winner_name": p.winner_name,
                "winner_uic": meta.get("uic") or m0.get("uic") or p.winner_uic,
                "value_eur": round(_spend_val(p)),
                "founded_year": meta.get("founded_year") or m0.get("founded_year"),
                "capital_eur": meta.get("capital_eur") if meta.get("capital_eur") is not None else m0.get("capital_eur"),
                "company_size": m0.get("size"),
                "vat_valid": meta.get("vat_valid") if meta.get("vat_valid") is not None else m0.get("vat_valid"),
                "detail_bg": cap_flag.get("detail_bg", ""),
                "detail_en": cap_flag.get("detail_en", ""),
                "risk_score": p.risk_score or 0,
                "publication_date": p.publication_date,
            })

        proc_l = (p.procedure_type or "").lower()
        if p.notice_type != "modification" and any(k in proc_l for k in ("neg-wo-call", "direct", "negotiated-without")):
            val = _spend_val(p)
            if val >= 200_000:
                direct_awards.append({
                    "external_id": p.external_id,
                    "file": _safe_id(p.external_id),
                    "title_bg": p.title_bg[:135],
                    "buyer_name": p.buyer_name,
                    "oblast_bg": p.oblast_name_bg,
                    "oblast_en": p.oblast_name_en,
                    "winner_name": p.winner_name,
                    "winner_uic": p.winner_uic,
                    "value_eur": round(val),
                    "risk_score": p.risk_score or 0,
                    "publication_date": p.publication_date,
                })

        if p.notice_type == "modification" and p.buyer_name and p.winner_name:
            mod_val = p.effective_value_eur or 0.0
            if 0 < mod_val <= 2_000_000_000:
                key = (p.buyer_name, p.winner_name[:90])
                ag = annex_groups.get(key)
                if not ag:
                    ag = {
                        "buyer_name": p.buyer_name,
                        "winner_name": p.winner_name,
                        "annex_count": 0,
                        "max_contract_eur": 0.0,
                        "reasons": set(),
                        "sample_contracts": [],
                    }
                    annex_groups[key] = ag
                ag["annex_count"] += 1
                ag["max_contract_eur"] = max(ag["max_contract_eur"], mod_val)
                if p.modification_reason:
                    ag["reasons"].add(p.modification_reason[:110])
                ag["sample_contracts"].append({
                    "external_id": p.external_id,
                    "file": _safe_id(p.external_id),
                    "title_bg": p.title_bg[:120],
                    "value_eur": round(mod_val),
                    "publication_date": p.publication_date,
                    "contract_ref": p.contract_ref,
                })

    capacity_sorted = sorted(capacity_anomalies, key=lambda x: x["value_eur"], reverse=True)

    # ── 5. Chart data: price-to-budget distribution (single vs competitive) ──
    edges = list(range(85, 100))  # bins: <85, 85..98 (1% wide), 99–100
    dist = {"single": [0] * (len(edges) + 1), "multi": [0] * (len(edges) + 1)}
    pcts: Dict[str, List[float]] = {"single": [], "multi": []}
    excluded_exact = 0
    for p in projects:
        if p.notice_type != "award" or not p.bids_count or p.bids_count < 1:
            continue
        est = p.estimated_value_eur or 0.0
        awd = p.awarded_value_eur or 0.0
        if est <= 0 or awd <= 0 or est > 2_000_000_000:
            continue
        pct = awd / est * 100.0
        if abs(pct - 100.0) < 0.01:
            excluded_exact += 1  # buyer re-published the awarded value as the estimate
            continue
        if pct < 40.0 or pct > 100.0:
            continue
        grp = "single" if p.bids_count == 1 else "multi"
        pcts[grp].append(pct)
        idx = 0 if pct < 85 else min(len(edges), int(pct) - 85 + 1)
        dist[grp][idx] += 1

    def _near(xs: List[float]) -> float:
        return round(sum(1 for x in xs if x >= 99.0) / len(xs) * 100.0, 1) if xs else 0.0

    def _disc(xs: List[float]) -> float:
        return round(100.0 - sum(xs) / len(xs), 2) if xs else 0.0

    price_distribution = {
        "bins": ["<85"] + [str(e) for e in edges],
        "single": dist["single"],
        "multi": dist["multi"],
        "single_n": len(pcts["single"]),
        "multi_n": len(pcts["multi"]),
        "single_near_ceiling_pct": _near(pcts["single"]),
        "multi_near_ceiling_pct": _near(pcts["multi"]),
        "single_avg_discount_pct": _disc(pcts["single"]),
        "multi_avg_discount_pct": _disc(pcts["multi"]),
        "excluded_exact_100": excluded_exact,
    }

    # ── 6. Chart data: authority concentration scatter ──
    top_firm_by_buyer: Dict[str, Dict[str, Any]] = {}
    for (bname, _), af in authority_firm.items():
        cur = top_firm_by_buyer.get(bname)
        if not cur or af["eur"] > cur["eur"]:
            top_firm_by_buyer[bname] = af
    authority_scatter = []
    for bname, at in authority_tot.items():
        if at["total_awards"] < 3 or at["total_eur"] < 500_000:
            continue
        af = top_firm_by_buyer.get(bname)
        if not af:
            continue
        authority_scatter.append([
            bname,
            at["governance_level"],
            at["total_awards"],
            round(at["total_eur"]),
            round(min(100.0, af["eur"] / at["total_eur"] * 100.0), 1),
            af["firm_name"],
            af["awards"],
            at["single_bid_awards"],
        ])
    authority_scatter.sort(key=lambda r: r[3], reverse=True)
    direct_sorted = sorted(direct_awards, key=lambda x: x["value_eur"], reverse=True)
    annex_sorted_raw = sorted(
        [a for a in annex_groups.values() if a["annex_count"] >= 2 or a["max_contract_eur"] >= 5_000_000],
        key=lambda x: (x["annex_count"], x["max_contract_eur"]),
        reverse=True,
    )[:12]
    annex_clusters = []
    for a in annex_sorted_raw:
        annex_clusters.append({
            "buyer_name": a["buyer_name"],
            "winner_name": a["winner_name"],
            "annex_count": a["annex_count"],
            "max_contract_eur": round(a["max_contract_eur"]),
            "reasons": sorted(a["reasons"])[:2],
            "sample_contracts": sorted(a["sample_contracts"], key=lambda c: c["publication_date"] or "", reverse=True)[:3],
        })

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "summary": {
            "captured_authorities_count": len(captured_candidates),
            "captured_eur": round(sum(c["contractor_eur"] for c in captured_candidates)),
            "consortium_awards_count": consortium_awards_count,
            "consortium_eur": round(consortium_eur),
            "unmasked_firms_count": len(firms_agg),
            "registry_enriched_firms_count": len(reg_map),
            "ceiling_snipers_count": len(snipers_all),
            "ceiling_snipers_eur": round(sum(s["awarded_eur"] for s in snipers_all)),
            "engineering_loophole_count": len(eng_cases),
            "engineering_loophole_eur": round(eng_total_eur),
            "engineering_single_bid_pct": round((eng_single_count / eng_with_bids) * 100.0, 1) if eng_with_bids else 0.0,
            "engineering_avg_ceiling_pct": round(sum(eng_pcts) / len(eng_pcts), 2) if eng_pcts else None,
            "capacity_anomalies_count": len(capacity_sorted),
            "direct_awards_count": len(direct_sorted),
            "direct_awards_eur": round(sum(d["value_eur"] for d in direct_sorted)),
        },
        "captured_authorities": captured_candidates[:20],
        "unmasked_groups": unmasked_groups,
        "ceiling_snipers": snipers_sorted[:20],
        "engineering_loophole": eng_cases_sorted[:18],
        "capacity_anomalies": capacity_sorted[:18],
        "direct_awards": direct_sorted[:15],
        "annex_clusters": annex_clusters,
        "price_distribution": price_distribution,
        "authority_scatter": authority_scatter,
    }
