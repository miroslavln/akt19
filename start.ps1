# Build fresh static JSON data and serve the static site locally on http://localhost:3000
param(
    [switch]$SkipSync,
    [int]$SinceDays = 365
)

Set-Location "d:\proj\BGAI"

if (-not $SkipSync) {
    Write-Host "Building static JSON data from TED / CAIS EOP (last $SinceDays days)..." -ForegroundColor Cyan
    & d:\proj\BGAI\backend\.venv\Scripts\python.exe -m backend.build_static --since-days $SinceDays
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "Building static Next.js export (frontend/out)..." -ForegroundColor Cyan
Set-Location "d:\proj\BGAI\frontend"
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Serving static site at http://localhost:3000 ..." -ForegroundColor Green
python -m http.server 3000 --directory "d:\proj\BGAI\frontend\out"
