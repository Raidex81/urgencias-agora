@echo off
rem Starts Urgencias Agora from the source code. Output is also saved to scripts\last-run.log.
cd /d "%~dp0\.."
echo Checking the building blocks...
call npm.cmd install --no-audit --no-fund > scripts\last-install.log 2>&1 || (type scripts\last-install.log & goto :err)
echo Starting Urgencias Agora...
powershell -NoProfile -Command "npm.cmd start 2>&1 | Tee-Object -FilePath 'scripts\last-run.log'"
exit /b
:err
echo Something went wrong. Take a screenshot of this window for Claude.
pause
