@echo off
setlocal
where pythonw.exe >nul 2>&1
if errorlevel 1 (
    echo Can Python 3.10+ cho Windows, kem Tcl/Tk va PATH.
    pause
    exit /b 1
)
start "" pythonw.exe -B "%~dp0mj809.py"
