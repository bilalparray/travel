@echo off
setlocal
pushd "%~dp0" || exit /b 1
call npm.cmd run dev
set "TUKTUK_EXIT_CODE=%ERRORLEVEL%"
popd
exit /b %TUKTUK_EXIT_CODE%
