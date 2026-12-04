@echo off
title TechSales AI - First-Time Setup
echo ============================================
echo   TechSales AI - First-Time Setup
echo ============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed.
  echo Please install Node.js LTS from https://nodejs.org/ and run SETUP.bat again.
  pause
  exit /b 1
)

echo [1/4] Installing server packages...
cd /d "%~dp0server"
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] Failed to install server packages.
  pause
  exit /b 1
)

echo [2/4] Building server...
call npm run build
if %errorlevel% neq 0 (
  echo [ERROR] Failed to build server.
  pause
  exit /b 1
)

echo [3/4] Installing interface packages...
cd /d "%~dp0client"
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] Failed to install interface packages.
  pause
  exit /b 1
)

echo [4/4] Building interface...
call npm run build
if %errorlevel% neq 0 (
  echo [ERROR] Failed to build interface.
  pause
  exit /b 1
)

echo.
echo ============================================
echo   Setup Complete! Double-click START.bat
echo   to launch TechSales AI.
echo ============================================
pause
