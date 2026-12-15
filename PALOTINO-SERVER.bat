@echo off
REM Palotino world keeper: keeps the PALOTINO room open from this PC and saves its world.
REM Free: it uses the same online setup as the game (no tunnel, no hosting). Close this window to stop.
REM The world is kept in palotino-world.json next to the MV2 folder. Restarts itself if it stops.
title Palotino world keeper
cd /d "%~dp0"
:loop
node scripts\palotino-keeper.mjs
echo Keeper stopped. Starting again in 5 seconds (close this window to stop for good).
timeout /t 5 /nobreak >nul
goto loop
