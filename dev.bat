@echo off
setlocal
cd /d "%~dp0" || exit /b 1
call npm.cmd run dev
if errorlevel 1 (
    echo Could not start the dev server. Check that Node.js is installed and run npm install.
    pause
    exit /b 1
)
