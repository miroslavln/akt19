# Акт 19 | Akt19.bg — Bulgarian Public Works & BoQ (`КСС`) Watchdog

A full-stack civic monitoring, procurement fraud detection, Bill-of-Quantities (`КСС`) unit-price auditing, and citizen GPS ground-truth platform for **Bulgaria** — tracking public works allocations (`CPV 45*` — roads, streets, water/sewerage, schools, parks, energy grid) across **National**, **Provincial (28 Oblasts)**, and **Municipal** contracting authorities.

## Key Capabilities

1. **Live Bulgarian Public Works Ingestion (`CAIS EOP` + `OCDS JSON`)**
   - Syncs live Bulgarian construction & public works notices, contract awards, and post-award modifications mirrored from **ЦАИС ЕОП (`app.eop.bg`)** to the official EU TED eForms v3 API (`buyer-country = BGR AND classification-cpv = 45*`), preserving direct links back to `https://app.eop.bg/today/...`.
   - Includes a direct **CAIS EOP / AOP OCDS JSON** uploader (`POST /api/ingest/ocds`) for daily or archival Open Contracting Data Standard packages from `aop.bg` and `data.egov.bg`.

2. **Official 28-Oblast Map of Bulgaria + Exact GPS Project Pins**
   - Classifies every contracting authority into **Държавно / National** (Ministries, АПИ, НКЖИ, ЕСО), **Областно / Provincial** (Regional Administrations, ВиК operators, regional grid/road districts), and **Общинско / Municipal** (Municipalities & district mayors).
   - Interactive **Eurostat GISCO (1:3M) 28-Oblast SVG Map of Bulgaria** (`BG311`–`BG425`) overlaid with **exact WGS84 GPS project pins**, KSS overcharge rings, and yellow citizen ground-truth alert beacons.

3. **Civil-Works `КСС` (Bill of Quantities) Line-Item Price Auditor**
   - Built-in **22-item Bulgarian Construction Price Catalog** (asphalt concrete, binder, crushed stone, road/garden concrete curbs, pavers, granite slabs, PEHD water mains, structural concrete, rebar steel, EPS insulation, PVC windows, LED lighting, park furniture).
   - Parses uploaded **`.xlsx` (Excel)**, **`.pdf`**, **`.csv`**, and **`.json`** `КСС` files from `app.eop.bg` dossiers (`POST /api/projects/{id}/kss/upload`), calculates exact line-item excess spend (`Надценка`), and injects `KSS_LINE_ITEM_OVERPRICE` red flags into the contract's fraud score.

4. **Citizen Ground-Truth, Satellite & On-Site Photo Verification**
   - 1-click **Google Satellite**, **Google Street View**, and **OpenStreetMap** inspection at every project's GPS coordinates.
   - Geotagged citizen field reports with on-site evidence photo uploads (`POST /api/projects/{id}/reports` — e.g. unbuilt/phantom works, crumbling asphalt, abandoned sites, or verified completions) that dynamically update map pins and project fraud risk scores.

5. **Procurement Fraud Engine + Live LLM Deep Audit + ЗДОИ (FOIA) Generator**
   - Detects single-bidder tenders (`1 оферта`), `98.5%–100%` ceiling-price clustering, direct negotiated awards without publication (`чл. 79 ЗОП`), compressed bid deadlines, post-award annexes (`чл. 116 ЗОП`), opaque unquantified physical scopes, and authority–contractor repeat concentration.
   - Optional live **Gemini** or **OpenAI** forensic audit (`POST /api/projects/{id}/audit`) and 1-click Bulgarian **Заявление по ЗДОИ** generator.

## Running Locally

### Quick Start (PowerShell)
```powershell
.\start.ps1
```

### Manual Start
1. **Backend (FastAPI on `http://127.0.0.1:8000`)**:
   ```powershell
   python -m venv backend\.venv
   backend\.venv\Scripts\pip.exe install -r backend\requirements.txt
   backend\.venv\Scripts\uvicorn.exe backend.app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
2. **Frontend (Next.js on `http://localhost:3000`)**:
   ```powershell
   cd frontend
   npm install --legacy-peer-deps
   npm run dev
   ```

### Running Tests
```powershell
backend\.venv\Scripts\python.exe -m backend.test_api
```
