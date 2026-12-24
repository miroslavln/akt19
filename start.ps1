# Start both the FastAPI Backend (port 8000) and Next.js Frontend (port 3000)
Write-Host "Starting BG Public Works Watch Backend (http://127.0.0.1:8000)..." -ForegroundColor Cyan
Start-Process -FilePath "d:\proj\BGAI\backend\.venv\Scripts\uvicorn.exe" -ArgumentList "backend.app.main:app --host 127.0.0.1 --port 8000 --reload" -WorkingDirectory "d:\proj\BGAI"

Write-Host "Starting BG Public Works Watch Frontend (http://localhost:3000)..." -ForegroundColor Green
Set-Location "d:\proj\BGAI\frontend"
npm run dev
