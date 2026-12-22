@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or 24 LTS from https://nodejs.org and reopen this file.
  pause
  exit /b 1
)
node server.mjs --open
if errorlevel 1 pause
