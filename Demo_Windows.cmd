@echo off
setlocal
pushd "%~dp0"
set "HOST=127.0.0.1"
set "PORT=8068"
set "DEMO_DB_PATH=%~dp0backend\data\demo-windows.db"
echo Open http://localhost:8068/ when startup completes. Press Ctrl+C to stop.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_demo.ps1"
if errorlevel 1 pause
popd
endlocal
