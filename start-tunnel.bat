@echo off
chcp 65001 >nul
title 人工客服 - 内网穿透启动器
color 0A

echo ================================================
echo   人工客服系统 - cpolar 内网穿透启动器
echo ================================================
echo.

:: 启动 9090 端口服务器
echo [1/2] 启动本地服务器 (端口 9090)...
start "客服服务器-9090" cmd /k "cd /d %~dp0 && node simple-server-9090-improved.js"
timeout /t 2 /nobreak >nul

:: 启动 cpolar 穿透 9090
echo [2/2] 启动 cpolar 内网穿透 (端口 9090)...
echo.
echo  稍等片刻，cpolar 将显示公网地址...
echo ================================================
echo.

start "cpolar-9090" cmd /k "cpolar http 9090"

echo 服务已启动！请在 cpolar 窗口中查看公网地址。
echo.
pause
