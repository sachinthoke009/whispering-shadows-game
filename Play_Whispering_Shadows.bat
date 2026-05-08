@echo off
title Whispering Shadows - Game Launcher
color 0c

echo.
echo ========================================================
echo.
echo       W H I S P E R I N G   S H A D O W S
echo.
echo ========================================================
echo.
echo [SYSTEM] Initializing Narrative Engine...
ping 127.0.0.1 -n 2 > nul
echo [SYSTEM] Loading Core Configurations...
ping 127.0.0.1 -n 2 > nul
echo [SYSTEM] Mounting Local Assets...
ping 127.0.0.1 -n 2 > nul
echo [SYSTEM] Boot sequence complete.
echo.
echo Launching Application...

:: Find the absolute path to the game view
set "GAME_PATH=%~dp0UI\Views\index.html"
set "GAME_URI=file:///%GAME_PATH:\=/%"

:: Launch using MS Edge in App Mode (strips browser UI to look like a native app)
start msedge --app="%GAME_URI%" --window-size=1280,720

exit
