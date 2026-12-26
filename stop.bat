@echo off
rem Stop the course. Your progress and files are kept.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" stop
pause
