@echo off
REM ROM CAT (cc.rom) - standalone browser window
cd /d "%~dp0"
python run-standalone.py %*
if errorlevel 1 pause
