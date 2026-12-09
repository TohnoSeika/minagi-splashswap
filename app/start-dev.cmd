@echo off
title SplashSwap 源码版
cd /d "%~dp0"

netstat -ano | findstr ":1420 " | findstr "LISTENING" >nul
if not errorlevel 1 goto already_running

echo.
echo   正在启动 SplashSwap 源码版……
echo   第一次要编译一会儿，别急。关掉这个窗口就会停止。
echo.
call npm run tauri dev
echo.
echo   源码版已经停止。
pause
exit /b

:already_running
echo.
echo   源码版已经在跑啦，先把那个控制台窗口关掉，再双击我一次。
echo.
pause
