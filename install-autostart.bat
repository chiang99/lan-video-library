@echo off
setlocal
cd /d "%~dp0"

REM Add the launcher shortcut to the Windows Startup folder,
REM so the service starts minimized after login.
set "LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\LanVideoLibrary.lnk"

powershell -NoProfile -Command "$ws=New-Object -ComObject WScript.Shell; $sc=$ws.CreateShortcut('%LNK%'); $sc.TargetPath='%~dp0start.bat'; $sc.WorkingDirectory='%~dp0'; $sc.WindowStyle=7; $sc.Description='LAN Video Library Launcher'; $sc.Save()"

if exist "%LNK%" (
  echo Autostart installed: the service will start minimized after next login.
) else (
  echo [ERROR] Failed to create the startup shortcut.
)

pause
