@echo off
REM Run once: starts the Palotino world keeper every time you log in to this PC.
REM To undo: schtasks /Delete /TN "MV2 Palotino keeper" /F
schtasks /Create /F /SC ONLOGON /TN "MV2 Palotino keeper" /TR "\"%~dp0PALOTINO-SERVER.bat\""
if errorlevel 1 (echo Could not add the startup task.) else (echo Palotino keeper will start at every log-in.)
pause
