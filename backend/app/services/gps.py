from sqlalchemy.orm import Session

from ..models import PublicWorksProject
from .geo_classifier import resolve_project_gps


def backfill_all_project_gps(db: Session) -> int:
    """Populate WGS84 coordinates for any projects missing latitude/longitude."""
    updated = 0
    for p in db.query(PublicWorksProject).all():
        if p.latitude is None or p.longitude is None:
            p.latitude, p.longitude = resolve_project_gps(
                p.oblast_code, p.municipality, p.buyer_name, p.title_bg, p.external_id
            )
            updated += 1
    if updated:
        db.commit()
    return updated
