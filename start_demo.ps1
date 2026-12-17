# Khởi động nhanh Hệ thống Quản lý Phục vụ bàn Nhà hàng Bia Hơi Phố Cổ (Windows PowerShell)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root 'backend'
$frontendDist = Join-Path $root 'frontend\dist'
$venvDir = Join-Path $backendDir '.venv'
$pyVenv = Join-Path $venvDir 'Scripts\python.exe'

if (-not (Test-Path $pyVenv)) {
    Write-Host "Tạo môi trường Python ảo tại $venvDir ..."
    $pyCmd = if (Get-Command py -ErrorAction SilentlyContinue) { 'py' } else { 'python' }
    if ($pyCmd -eq 'py') { & py -3 -m venv $venvDir } else { & python -m venv $venvDir }
    if ($LASTEXITCODE -ne 0) { throw "Không thể tạo Python venv" }
    & $pyVenv -m pip install --upgrade pip
    & (Join-Path $venvDir 'Scripts\pip.exe') install -r (Join-Path $backendDir 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw "Cài đặt requirements.txt thất bại" }
}

$env:FRONTEND_DIR = $frontendDist
if (-not $env:HOST) { $env:HOST = '0.0.0.0' }
if (-not $env:PORT) { $env:PORT = '8000' }

Write-Host "Đang khởi động hệ thống tại http://localhost:$($env:PORT)/ ..."
Write-Host "Tài khoản mẫu (mật khẩu 123456): waiter_demo, kitchen_demo, bar_demo, cashier_demo, manager_demo"
Set-Location $backendDir
& $pyVenv run.py
