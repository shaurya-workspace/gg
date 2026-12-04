@echo off
title TechSales AI - Stopping...
echo ============================================
echo   Stopping TechSales AI...
echo ============================================

set PID_FILE=%~dp0data\server.pid

if exist "%PID_FILE%" (
  set /p SERVER_PID=<"%PID_FILE%"
  echo Stopping TechSales AI server (PID %SERVER_PID%)...
  taskkill /PID %SERVER_PID% /F >nul 2>nul
  del "%PID_FILE%" >nul 2>nul
  echo TechSales AI has been stopped safely.
) else (
  echo Checking for any running TechSales AI server on port 4000...
  for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":4000" ^| findstr "LISTENING"') do (
    taskkill /PID %%a /F >nul 2>nul
  )
  echo TechSales AI is stopped.
)

timeout /t 2 >nul
