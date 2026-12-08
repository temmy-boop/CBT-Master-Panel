@echo off
title CBT Master Panel
cd /d "%~dp0"

if not exist node_modules (
  echo Installing dependencies for the first time...
  call npm install
)

echo.
echo Starting the CBT Master Panel...
echo This window must stay open while you use the site.
echo.

call npm run dev -- --host

pause
