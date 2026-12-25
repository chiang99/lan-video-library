@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title 重置管理员密码 - 局域网片库

set "NODE_EXE=%~dp0runtime\node\node.exe"
if not exist "%NODE_EXE%" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [错误] 未找到 Node.js。请先双击 start.bat 初始化项目环境。
    pause
    exit /b 1
  )
  set "NODE_EXE=node"
)

"%NODE_EXE%" "%~dp0scripts\reset-admin-password.js"
echo.
pause
