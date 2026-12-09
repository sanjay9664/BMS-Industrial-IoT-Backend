Write-Host "=== SochIoT BMS Local Dev Startup ===" -ForegroundColor Cyan

# 1. Ensure Docker Desktop is running
$dockerOk = $false
try {
    docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $dockerOk = $true }
} catch {}

if (-not $dockerOk) {
    Write-Host "Starting Docker Desktop..." -ForegroundColor Yellow
    Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    Write-Host "Waiting for Docker Engine to become ready..." -ForegroundColor Yellow
    for ($i = 0; $i -lt 36; $i++) {
        Start-Sleep -Seconds 3
        docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { $dockerOk = $true; break }
    }
}

if (-not $dockerOk) {
    Write-Error "Docker Engine did not start. Please open Docker Desktop manually and re-run."
    exit 1
}

$backendDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontendDir = Join-Path (Split-Path -Parent $backendDir) "frontend"

# 2. Start PostgreSQL, MongoDB, Redis, EMQX containers
Set-Location $backendDir
docker compose up -d postgres mongodb redis emqx

# 3. Ensure Prisma schema & seed are synced
npx.cmd prisma db push
npm.cmd run prisma:seed

# 4. Start Backend on port 4000
Write-Host "Starting Backend API (http://localhost:4000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$backendDir'; npm.cmd run dev"

# 5. Start Frontend on port 3000 if not already listening
$feUp = netstat -ano | Select-String ":3000\s+.*LISTENING"
if (-not $feUp) {
    Write-Host "Starting Frontend (http://localhost:3000)..." -ForegroundColor Green
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$frontendDir'; npm.cmd run dev"
} else {
    Write-Host "Frontend already listening on http://localhost:3000" -ForegroundColor Cyan
}

Write-Host "Ready! Open http://localhost:3000 (admin@sochiot.com / SochIoT@2026!)" -ForegroundColor Green
