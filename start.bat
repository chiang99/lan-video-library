@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

REM ============================================================
REM LAN Video Library - Launcher
REM Double-click to start. First run auto-provisions the Node runtime,
REM installs dependencies and builds the frontend; later runs go offline.
REM Close this black window to stop the service.
REM ============================================================

REM ---- Locate / provision Node.js ----
set "NODE_DIR="

REM 1) Bundled portable runtime; download it on first run if missing
if exist "%~dp0runtime\node\node.exe" (
  set "NODE_DIR=%~dp0runtime\node"
) else (
  echo [0/3] First run: preparing Node.js runtime...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\prepare-runtime.ps1"
  if exist "%~dp0runtime\node\node.exe" set "NODE_DIR=%~dp0runtime\node"
)

REM 2) Already on system PATH
if not defined NODE_DIR (
  where node >nul 2>nul
  if not errorlevel 1 for /f "delims=" %%n in ('where node') do set "NODE_DIR=%%~dp"
)

REM 3) Common system-wide install locations
if not defined NODE_DIR (
  for %%D in (
    "%ProgramFiles%\nodejs"
    "%ProgramFiles(x86)%\nodejs"
    "%LOCALAPPDATA%\Programs\nodejs"
  ) do (
    if exist "%%~D\node.exe" set "NODE_DIR=%%~D"
  )
)

REM 4) Managed fallback: workbuddy bundled Node (latest version folder)
if not defined NODE_DIR (
  for /f "delims=" %%D in ('dir /b /ad "%USERPROFILE%\.workbuddy\binaries\node\versions\*" 2^>nul') do (
    if exist "%USERPROFILE%\.workbuddy\binaries\node\versions\%%D\node.exe" set "NODE_DIR=%USERPROFILE%\.workbuddy\binaries\node\versions\%%D"
  )
)

REM 5) Managed fallback: Doubao sandbox bundled Node
if not defined NODE_DIR (
  for /f "delims=" %%D in ('dir /b /ad "%LOCALAPPDATA%\Doubao\User Data\sandbox_runtime\bases\*\node" 2^>nul') do (
    if exist "%%D\node.exe" set "NODE_DIR=%%D"
  )
)

if not defined NODE_DIR (
  echo [ERROR] Node.js could not be provisioned. Check network and retry,
  echo or install Node.js 20+ manually: https://nodejs.org/
  pause
  exit /b 1
)

set "PATH=!NODE_DIR!;!PATH!"

REM ---- Provision / locate FFmpeg (ffmpeg/ffprobe); missing toolchain does not block startup ----
echo [tools] Preparing FFmpeg toolchain...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\prepare-ffmpeg.ps1"
if exist "%~dp0runtime\ffmpeg\bin" set "PATH=%~dp0runtime\ffmpeg\bin;!PATH!"

REM 1. Backend dependencies
if not exist "node_modules" (
  echo [1/3] Installing backend dependencies...
  npm install --registry=https://registry.npmmirror.com
  if errorlevel 1 (
    echo [ERROR] Backend dependencies install failed.
    pause
    exit /b 1
  )
)

REM 2. Frontend dependencies (only needed to rebuild web/dist)
if not exist "web\dist" (
  if not exist "web\node_modules" (
    echo [2/3] Installing frontend dependencies...
    npm --prefix web install --registry=https://registry.npmmirror.com
    if errorlevel 1 (
      echo [ERROR] Frontend dependencies install failed.
      pause
      exit /b 1
    )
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
