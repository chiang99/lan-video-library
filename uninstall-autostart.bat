@echo off
setlocal

set "LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\LanVideoLibrary.lnk"

if exist "%LNK%" (
  del "%LNK%"
  echo Autostart removed.
) else (
  echo No autostart entry found.
)

pause
