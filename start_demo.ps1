# Khởi động nhanh Hệ thống Quản lý Phục vụ bàn Nhà hàng Bia Hơi Phố Cổ (Windows PowerShell)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root 'backend'
$frontendDist = Join-Path $root 'frontend\dist'
$venvDir = Join-Path $backendDir '.venv'
$pyVenv = Join-Path $venvDir 'Scripts\python.exe'

if (-not (Test-Path $pyVenv)) {
    Write-Host "Tạo môi trường Python ảo tại $venvDir ..."
    if (Get-Command python -ErrorAction SilentlyContinue) { & python -m venv $venvDir }
    else { & py -3 -m venv $venvDir }
    if ($LASTEXITCODE -ne 0) { throw "Không thể tạo Python venv" }
}
& $pyVenv -c 'import importlib.util as u,sys;sys.exit(any(u.find_spec(x) is None for x in sys.argv[1:]))' fastapi uvicorn pydantic
if ($LASTEXITCODE -ne 0) {
    & $pyVenv -m pip install -r (Join-Path $backendDir 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw "Cài đặt requirements.txt thất bại" }
}

$env:APP_MODE = 'DEMO'
$env:SEED_ON_START = '1'
$env:DB_PATH = if ($env:DEMO_DB_PATH) { $env:DEMO_DB_PATH } else { Join-Path $backendDir 'data\demo-phase1.db' }
$env:FRONTEND_DIR = $frontendDist
if (-not $env:HOST) { $env:HOST = '127.0.0.1' }
if (-not $env:PORT) { $env:PORT = '8000' }

Write-Host "Đang khởi động hệ thống tại http://localhost:$($env:PORT)/ ..."
Write-Host "Tài khoản mẫu (mật khẩu 123456): waiter_demo, kitchen_demo, bar_demo, cashier_demo, manager_demo"
Push-Location -LiteralPath $backendDir
try { & $pyVenv run.py } finally { Pop-Location }
