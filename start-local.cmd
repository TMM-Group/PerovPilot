@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Build the frontend first with npm ci and npm run build.
  goto fail
)
if not exist ".venv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (
    python -m venv .venv
  ) else (
    py -3 -m venv .venv
  )
  if errorlevel 1 goto fail
)
".venv\Scripts\python.exe" -c "import sys; assert sys.version_info >= (3,11)" || goto fail
fc /b "requirements.txt" ".venv\perovpilot-ready" >nul 2>nul
if errorlevel 1 (
  echo Installing Python dependencies in the project environment...
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto fail
  copy /y "requirements.txt" ".venv\perovpilot-ready" >nul || goto fail
)
echo Open http://127.0.0.1:8765/ once the server starts. Press Ctrl+C to stop.
".venv\Scripts\python.exe" -m perovpilot.start
if errorlevel 1 goto fail
exit /b 0
:fail
echo Check Python 3.11+, network and the messages above.
pause
exit /b 1
