# Акт 19 | Akt19.bg — Bulgarian Public Works & BoQ (`КСС`) Monitor

A **zero-database, static** civic monitoring platform for **Bulgaria** that tracks public works procurement (`CPV 45*` — roads, streets, water/sewerage, schools, parks, energy grid) across **National**, **Provincial (28 Oblasts)**, and **Municipal** contracting authorities.

## Architecture (Static + Weekly Refresh)

- **No hosted database, no runtime backend server.**
- A weekly GitHub Action ([weekly-build-deploy.yml](.github/workflows/weekly-build-deploy.yml)) fetches the last 12 months of Bulgarian public works notices (`CPV 45*`) from **ЦАИС ЕОП** via the official EU TED eForms v3 API, runs the fraud and unit-cost scoring pipeline (`backend/build_static.py`) in an ephemeral SQLite build database, and exports plain JSON files into `frontend/public/data/`:
  - `data/index.json` — columnar index (~335 KB gzipped for ~3,600 contracts) driving instant client-side filtering, search, KPIs, and the 28-Oblast map.
  - `data/projects/<id>.json` — per-contract detail loaded on demand when opening a contract drawer.
  - `data/kss-catalog.json` — 22-item Bulgarian civil-works reference price catalogue for in-browser `КСС` auditing.
- **Fast First Screen**: Next.js static export (`output: "export"`) pre-renders the headline, KPIs, 28-Oblast map, and top 40 contracts directly into `index.html`, while preloading `data/index.json` in parallel for instant client-side filtering.
- **100% Client-Side `КСС` (Bill of Quantities) Auditor**: Drop any `.xlsx` (Excel), `.csv`, or `.json` `КСС` file from `app.eop.bg` into a contract drawer to benchmark unit prices locally in your browser — nothing is uploaded.
- **1-Click ЗДОИ (Bulgarian FOIA) Generator**: Generates ready-to-copy Bulgarian Access to Public Information requests pre-filled with the contract ID, CAIS EOP link, and triggered red-flag questions.

## Running Locally

### Build data + static export + serve on `http://localhost:3000`
```powershell
.\start.ps1
```
*(Pass `-SkipSync` if `frontend/public/data/` is already built and you only want to rebuild/serve the frontend.)*

### Manual commands
1. **Generate static data (last 365 days from TED/CAIS EOP)**:
   ```powershell
   python -m venv backend\.venv
   backend\.venv\Scripts\pip.exe install -r backend\requirements.txt
   backend\.venv\Scripts\python.exe -m backend.build_static --since-days 365
   ```
   *(Optional curated inputs: drop extra OCDS packages into `content/ocds/*.json` or real `КСС` files into `content/kss/<external_id>.xlsx` before building.)*
2. **Build & serve static frontend**:
   ```powershell
   cd frontend
   npm install --legacy-peer-deps
   npm run build
   python -m http.server 3000 --directory out
   ```

## Deploying (Free Static Hosting)
- **GitHub Pages**: Enable *Settings → Pages → Source: GitHub Actions*. The included workflow builds fresh data every Monday at `05:00 UTC` and deploys `frontend/out` automatically. (If you attach a custom domain like `akt19.bg`, set repository variable `USE_CUSTOM_DOMAIN=true` so paths resolve from `/`.)
- **Cloudflare Pages / Netlify / Vercel**: Point the build command at `python -m backend.build_static && cd frontend && npm ci --legacy-peer-deps && npm run build` and publish `frontend/out`.
