@echo off
REM Double-click this to start Exam Prep.
REM It opens your browser at http://127.0.0.1:5000 and leaves this window
REM running as the server. Close the window (or press Ctrl+C) to stop it.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" %*
pause
