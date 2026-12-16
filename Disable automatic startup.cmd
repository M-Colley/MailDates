@echo off
setlocal
title Disable MailDates automatic startup
node.exe "%~dp0scripts\launch.mjs" --disable
set "status=%errorlevel%"
pause
exit /b %status%
