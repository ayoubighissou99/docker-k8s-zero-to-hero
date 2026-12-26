@echo off
rem Docker and Kubernetes: Zero to Hero - double-click to start the course (Windows).
rem Needs Docker Desktop. Everything else runs inside one container.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" %*
if "%~1"=="" pause
