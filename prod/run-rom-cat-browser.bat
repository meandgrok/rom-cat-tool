@echo off
setlocal
cd /d "%~dp0.."
python run-standalone.py %*
