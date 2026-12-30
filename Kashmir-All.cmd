@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\import-kashmir.ps1" --all
if errorlevel 1 (
  echo Import stopped. Check the error above.
) else (
  echo Import and publication finished. Refresh your admin panel.
)
pause

