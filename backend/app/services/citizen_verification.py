import json
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from ..database import UPLOADS_DIR
from ..models import CitizenFieldReport, PublicWorksProject
from .fraud_sanity_engine import _finalize_project_scoring
from .geo_classifier import resolve_project_gps


ALERT_VERDICTS = {"unbuilt_phantom", "poor_quality", "abandoned"}


def backfill_all_project_gps(db: Session) -> int:
    """Populate WGS84 GPS coordinates for any projects missing latitude/longitude."""
    updated = 0
    for p in db.query(PublicWorksProject).all():
        if p.latitude is None or p.longitude is None:
            lat, lon = resolve_project_gps(
                p.oblast_code,
                p.municipality,
                p.buyer_name,
                p.title_bg,
                p.external_id,
            )
            p.latitude = lat
            p.longitude = lon
            updated += 1
    if updated:
        db.commit()
    return updated


def sync_project_citizen_flags(db: Session, project: PublicWorksProject) -> None:
    """Update citizen report counts on a project and inject/remove CITIZEN_GROUND_TRUTH_ALERT red flag."""
    reports = (
        db.query(CitizenFieldReport)
        .filter(CitizenFieldReport.project_id == project.id)
        .order_by(CitizenFieldReport.created_at.desc())
        .all()
    )
    alerts = [r for r in reports if r.verdict in ALERT_VERDICTS]
    project.citizen_reports_count = len(reports)
    project.citizen_alerts_count = len(alerts)

    flags = [f for f in json.loads(project.flags_json or "[]") if f.get("code") != "CITIZEN_GROUND_TRUTH_ALERT"]
    if alerts:
        has_phantom = any(r.verdict == "unbuilt_phantom" for r in alerts)
        sev = "critical" if has_phantom else "high"
        pts = 28 if has_phantom else 18
        latest = alerts[0]
        flags.append({
            "code": "CITIZEN_GROUND_TRUTH_ALERT",
            "severity": sev,
            "points": pts,
            "title_bg": (
                f"Граждански сигнал от терен ({len(alerts)} бр.): "
                + ("Неизпълнен / фантомен обект!" if has_phantom else "Некачествено строителство / разрушения")
            ),
            "title_en": (
                f"Citizen Ground-Truth Alert ({len(alerts)}): "
                + ("Unbuilt / Phantom Works Reported!" if has_phantom else "Crumbling / Defective Site Execution")
            ),
            "detail_bg": f"Проверка на място от граждани ({latest.author_name}): „{latest.note[:170]}“",
            "detail_en": f"On-site citizen verification ({latest.author_name}): '{latest.note[:170]}'",
        })

    metrics = json.loads(project.extracted_metrics_json or "{}")
    _finalize_project_scoring(project, flags, metrics)
    db.commit()


def create_citizen_report(
    db: Session,
    project: PublicWorksProject,
    verdict: str,
    note: str,
    author_name: Optional[str] = None,
    gps_lat: Optional[float] = None,
    gps_lon: Optional[float] = None,
    photo_bytes: Optional[bytes] = None,
    photo_filename: Optional[str] = None,
) -> CitizenFieldReport:
    photo_url = None
    if photo_bytes and photo_filename:
        ext = Path(photo_filename).suffix.lower()
        if ext not in (".jpg", ".jpeg", ".png", ".webp", ".svg"):
            ext = ".jpg"
        safe_name = f"report_{project.id}_{uuid.uuid4().hex[:10]}{ext}"
        dest = UPLOADS_DIR / safe_name
        dest.write_bytes(photo_bytes)
        photo_url = f"/uploads/{safe_name}"

    rep = CitizenFieldReport(
        project_id=project.id,
        author_name=(author_name or "").strip() or "Граждански наблюдател",
        verdict=verdict,
        note=note.strip(),
        photo_url=photo_url,
        gps_lat=gps_lat if gps_lat is not None else project.latitude,
        gps_lon=gps_lon if gps_lon is not None else project.longitude,
        upvotes=1,
    )
    db.add(rep)
    db.commit()
    db.refresh(rep)
    sync_project_citizen_flags(db, project)
    return rep


def _write_demo_evidence_svg(filename: str, badge_bg: str, accent: str, scene_title: str, subtitle: str, timestamp_str: str, gps_str: str, defect_type: str) -> str:
    """Create crisp illustrative site-inspection evidence cards in /uploads for initial seeded citizen reports."""
    path = UPLOADS_DIR / filename
    if not path.exists():
        visual_layer = ""
        if defect_type == "cracked_road":
            visual_layer = """
              <rect x="0" y="95" width="640" height="265" fill="#334155"/>
              <polygon points="150,95 490,95 610,360 30,360" fill="#1e293b"/>
              <line x1="320" y1="105" x2="320" y2="350" stroke="#facc15" stroke-width="6" stroke-dasharray="22 18"/>
              <path d="M210,160 L245,195 L220,235 L268,280 L250,335" stroke="#ef4444" stroke-width="4.5" fill="none"/>
              <ellipse cx="410" cy="255" rx="58" ry="26" fill="#0f172a" stroke="#f97316" stroke-width="3"/>
              <ellipse cx="412" cy="258" rx="42" ry="16" fill="#475569"/>
            """
        elif defect_type == "unbuilt_mud":
            visual_layer = """
              <rect x="0" y="95" width="640" height="265" fill="#422006"/>
              <rect x="65" y="135" width="510" height="150" rx="8" fill="#291505" stroke="#f59e0b" stroke-width="3" stroke-dasharray="10 8"/>
              <circle cx="190" cy="210" r="36" fill="#1c1917" stroke="#78716c" stroke-width="4"/>
              <line x1="190" y1="210" x2="460" y2="210" stroke="#78716c" stroke-width="26" stroke-linecap="round"/>
              <text x="320" y="325" text-anchor="middle" fill="#fde68a" font-family="sans-serif" font-size="15" font-weight="bold">РАЗКОПАНА ТРАНШЕЯ БЕЗ АСФАЛТ / OPEN UNPAVED TRENCH</text>
            """
        else:
            visual_layer = """
              <rect x="0" y="95" width="640" height="265" fill="#064e3b"/>
              <rect x="130" y="125" width="380" height="195" rx="8" fill="#ecfdf5" stroke="#10b981" stroke-width="4"/>
              <rect x="165" y="155" width="70" height="55" rx="4" fill="#38bdf8"/>
              <rect x="285" y="155" width="70" height="55" rx="4" fill="#38bdf8"/>
              <rect x="405" y="155" width="70" height="55" rx="4" fill="#38bdf8"/>
              <rect x="285" y="240" width="70" height="80" rx="4" fill="#047857"/>
            """

        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <rect width="640" height="360" fill="#0f172a"/>
  {visual_layer}
  <rect x="0" y="0" width="640" height="95" fill="#020617" fill-opacity="0.92"/>
  <rect x="16" y="16" width="185" height="24" rx="5" fill="{accent}"/>
  <text x="108" y="32" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="11" font-weight="bold">{badge_bg}</text>
  <text x="620" y="32" text-anchor="end" fill="#94a3b8" font-family="monospace" font-size="11">{timestamp_str} · GPS {gps_str}</text>
  <text x="18" y="60" fill="#f8fafc" font-family="sans-serif" font-size="15" font-weight="bold">{scene_title}</text>
  <text x="18" y="80" fill="#cbd5e1" font-family="sans-serif" font-size="12">{subtitle}</text>
</svg>"""
        path.write_text(svg, encoding="utf-8")
    return f"/uploads/{filename}"


def seed_initial_citizen_reports(db: Session) -> int:
    """Seed initial geotagged citizen verification reports with site evidence visuals."""
    if db.query(CitizenFieldReport).count() > 0:
        return 0

    created = 0
    projects = db.query(PublicWorksProject).all()
    for p in projects:
        t_low = (p.title_bg or "").lower()
        gps_txt = f"{p.latitude or 42.7:.4f}, {p.longitude or 25.3:.4f}"

        if "blg1042" in t_low:
            img = _write_demo_evidence_svg(
                "evidence_blg1042.svg",
                "ГРАЖДАНСКИ СИГНАЛ · ДЕФЕКТИ",
                "#dc2626",
                "Път BLG1042 (Благоевград) — Напукан асфалт и липсващи банкети",
                "Измерена дебелина на износения пласт ~2.5 см вместо заложените 5 см в КСС",
                "2026-12-21 14:15",
                gps_txt,
                "cracked_road",
            )
            rep = CitizenFieldReport(
                project_id=p.id,
                author_name="инж. Димитър Колев (местен жител)",
                verdict="poor_quality",
                note="Само месец след отчитането по Акт 19 асфалтът в източния участък вече има надлъжни пукнатини и пропадания, а отводнителните окопи изобщо не са изградени.",
                photo_url=img,
                gps_lat=p.latitude,
                gps_lon=p.longitude,
                upvotes=19,
            )
            db.add(rep)
            db.commit()
            sync_project_citizen_flags(db, p)
            created += 1

        elif "враца" in t_low and "водопровод" in t_low:
            img = _write_demo_evidence_svg(
                "evidence_vratsa_vik.svg",
                "ФАКТ ПРОВЕРКА · НЕЗАВЪРШЕНО",
                "#d97706",
                "гр. Враца — Разкопана улица без възстановена асфалтова настилка",
                "Платени 3600 кв.м асфалтиране в КСС, но улицата е оставена на кал и чакъл",
                "2026-12-22 10:40",
                gps_txt,
                "unbuilt_mud",
            )
            rep = CitizenFieldReport(
                project_id=p.id,
                author_name="Мария Николова (кв. Дъбника)",
                verdict="unbuilt_phantom",
                note="Тръбите бяха положени, но възстановяването на асфалтовата настилка (за което са актувани над €300,000) не е извършено — цялата улица е в кал и пропаднали шахти.",
                photo_url=img,
                gps_lat=p.latitude,
                gps_lon=p.longitude,
                upvotes=27,
            )
            db.add(rep)
            db.commit()
            sync_project_citizen_flags(db, p)
            created += 1

        elif "видин" in t_low and "свлачище" in t_low:
            img = _write_demo_evidence_svg(
                "evidence_vidin_ii11.svg",
                "СИГНАЛ · ЛИПСА НА ТЕХНИКА",
                "#dc2626",
                "Републикански път II-11 край Видин — Няма строителна техника на обекта",
                "Възложено „по спешност“ без търг за €3.09M, а участъкът стои само с конуси",
                "2026-12-23 16:05",
                gps_txt,
                "unbuilt_mud",
            )
            rep = CitizenFieldReport(
                project_id=p.id,
                author_name="Сдружение Граждански Контрол Видин",
                verdict="unbuilt_phantom",
                note="Въпреки че поръчката беше дадена чрез пряко договаряне с мотив „неотложна аварийност“, две седмици по-късно на участъка няма нито един багер и подпорна стена не се строи.",
                photo_url=img,
                gps_lat=p.latitude,
                gps_lon=p.longitude,
                upvotes=34,
            )
            db.add(rep)
            db.commit()
            sync_project_citizen_flags(db, p)
            created += 1

        elif "вела благоева" in t_low:
            img = _write_demo_evidence_svg(
                "evidence_vt_school.svg",
                "ПОТВЪРДЕНО · РЕАЛНО ИЗПЪЛНЕНО",
                "#059669",
                "СУ „Вела Благоева“ (В. Търново) — Завършена топлоизолация и нова дограма",
                "Проверено от родителското настоятелство: 10 см изолация, PVC дограма и LED тела",
                "2026-12-20 12:30",
                gps_txt,
                "verified_school",
            )
            rep = CitizenFieldReport(
                project_id=p.id,
                author_name="Петър Георгиев (Родителски съвет)",
                verdict="verified_ok",
                note="Ремонтът е изпълнен качествено и в срок — цялата фасада е санирана, дограмата във всички класни стаи е сменена и отоплението работи отлично.",
                photo_url=img,
                gps_lat=p.latitude,
                gps_lon=p.longitude,
                upvotes=15,
            )
            db.add(rep)
            db.commit()
            sync_project_citizen_flags(db, p)
            created += 1

    return created
