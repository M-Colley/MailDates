@echo off
setlocal
title MailDates Outlook and automatic startup setup
node.exe -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(process.arch==='x64' && (a>24 || a===24 && b>=12) ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js LTS for Windows x64 from https://nodejs.org/en/download
  echo Include npm and use version 24.12 or newer. Then reopen Enable Outlook add-in.cmd.
  pause
  exit /b 1
)
node.exe "%~dp0scripts\launch.mjs" --enable
set "status=%errorlevel%"
pause
exit /b %status%
