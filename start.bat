@echo off
setlocal
cd /d "%~dp0"

REM ============================================================
REM LAN Video Library - Launcher
REM Double-click to start; close this black window to stop the service.
REM On first run it installs dependencies and builds the frontend.
REM ============================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install Node.js 20+ and add it to PATH.
  echo Download: https://nodejs.org/
  pause
  exit /b 1
)

REM 1. Backend dependencies
if not exist "node_modules" (
  echo [1/3] Installing backend dependencies...
  npm install
  if errorlevel 1 (
    echo [ERROR] Backend dependencies install failed.
    pause
    exit /b 1
  )
)

REM 2. Frontend dependencies
if not exist "web\node_modules" (
  echo [2/3] Installing frontend dependencies...
  npm --prefix web install
  if errorlevel 1 (
    echo [ERROR] Frontend dependencies install failed.
    pause
    exit /b 1
  )
)

REM 3. Frontend build output
if not exist "web\dist" (
  echo [3/3] Building frontend pages...
  npm run build:web
  if errorlevel 1 (
    echo [ERROR] Frontend build failed.
    pause
    exit /b 1
  )
)

echo.
echo ============================================================
echo  Starting LAN Video Library...
echo  Local:   http://127.0.0.1:8080
echo  LAN:     http://THIS_PC_IP:8080  ^(actual IP is printed in log^)
echo  Close this window to stop the service.
echo ============================================================
echo.

REM Open the browser 3 seconds after startup (does not block the service)
start "" cmd /c "timeout /t 3 >nul & start http://127.0.0.1:8080"

node server/index.js

echo.
echo Service exited. Press any key to close this window.
pause >nul
