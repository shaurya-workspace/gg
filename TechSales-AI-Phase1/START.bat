@echo off
title TechSales AI - Starting...
echo ============================================
echo   Starting TechSales AI...
echo ============================================

cd /d "%~dp0server"

if not exist "dist\index.js" (
  echo First-time build not found. Please run SETUP.bat first.
  pause
  exit /b 1
)

set NODE_ENV=production
set PORT=4000
set HOST=127.0.0.1

start "TechSales AI Server" /min cmd /c "node dist/index.js"

echo Waiting for TechSales AI to become ready...
timeout /t 3 /nobreak >nul

start http://127.0.0.1:4000
echo TechSales AI is running at http://127.0.0.1:4000
echo To stop the software later, double-click STOP.bat.
timeout /t 3 >nul
