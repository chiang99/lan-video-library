@echo off
setlocal
set PORT=8080

echo Stopping LAN Video Library service (port %PORT%)...

set FOUND=0
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%PORT% " ^| findstr LISTENING') do (
  echo Killing process PID %%p
  taskkill /PID %%p /F >nul 2>nul
  set FOUND=1
)

if "%FOUND%"=="0" (
  echo No running service found on port %PORT%.
) else (
  echo Service stopped.
)

pause
