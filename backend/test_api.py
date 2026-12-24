"""End-to-end API & fraud-engine verification suite for BG Public Works Watch."""
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)


def run_checks() -> None:
    # 1. Health check
    r = client.get("/api/health")
    assert r.status_code == 200, r.text
    health = r.json()
    assert health["projects_count"] >= 50, f"Expected >=50 seeded/live projects, got {health}"

    # 2. Overview check
    r = client.get("/api/overview")
    assert r.status_code == 200, r.text
    ov = r.json()
    assert ov["total_spend_eur"] > 10_000_000
    assert ov["flagged_projects_count"] >= 10
    gov_levels = {g["level"] for g in ov["by_governance_level"]}
    assert gov_levels == {"national", "provincial", "municipal"}

    # 3. Oblasts check (all 28 Bulgarian Oblasts present)
    r = client.get("/api/oblasts")
    assert r.status_code == 200, r.text
    oblasts = r.json()
    assert len(oblasts) == 28, f"Expected 28 Oblasts, got {len(oblasts)}"

    # 4. Projects filter & unit-cost sanity check
    r = client.get("/api/projects?risk_level=critical")
    assert r.status_code == 200, r.text
    crit = r.json()
    assert crit["total"] >= 3
    first = crit["items"][0]
    assert first["risk_score"] >= 65
    assert len(first["flags"]) >= 2
    assert len(first["zdoi_questions"]) >= 2

    # 5. Deep AI/Heuristic Audit endpoint check
    pid = first["id"]
    r = client.post(f"/api/projects/{pid}/audit", json={})
    assert r.status_code == 200, r.text
    audited = r.json()
    assert audited["ai_summary_bg"] and audited["ai_summary_en"]
    assert audited["latitude"] is not None and audited["longitude"] is not None

    # 6. Feature 1: KSS (Bill of Quantities) catalog, seeded KSS & CSV upload check
    r = client.get("/api/kss/catalog")
    assert r.status_code == 200 and len(r.json()) >= 20
    r = client.get("/api/kss/template.csv")
    assert r.status_code == 200 and "Плътен асфалтобетон" in r.text

    r_kss = client.get("/api/projects?has_kss=true&sort_by=overcharge_desc")
    assert r_kss.status_code == 200
    kss_projs = r_kss.json()["items"]
    assert len(kss_projs) >= 6, "Expected seeded KSS projects"
    top_kss_proj = kss_projs[0]
    assert top_kss_proj["kss_overcharge_eur"] > 100_000

    r_detail_kss = client.get(f"/api/projects/{top_kss_proj['id']}/kss")
    assert r_detail_kss.status_code == 200
    assert r_detail_kss.json()["flagged_items_count"] >= 2

    # 7. Feature 2: Citizen Ground-Truth reports & evidence photo serving check
    r_cit = client.get("/api/projects?has_citizen_reports=true")
    assert r_cit.status_code == 200
    cit_projs = r_cit.json()["items"]
    assert len(cit_projs) >= 4
    rep_list = client.get(f"/api/projects/{cit_projs[0]['id']}/reports").json()
    assert len(rep_list) >= 1
    if rep_list[0].get("photo_url"):
        r_img = client.get(rep_list[0]["photo_url"])
        assert r_img.status_code == 200

    print(
        f"ALL V2 CHECKS PASSED! Projects={ov['total_projects']}, "
        f"KSS_Overcharge=EUR {ov['total_kss_overcharge_eur']:,.2f}, "
        f"Citizen_Reports={ov['citizen_reports_total']} (Alerts={ov['citizen_alerts_total']})"
    )


if __name__ == "__main__":
    run_checks()
