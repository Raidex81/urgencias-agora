@echo off
rem Publishes a new Urgencias Agora version: sets the version, commits, tags and pushes.
rem GitHub then checks it, builds the Windows and Mac installers, and installed apps update.
cd /d "%~dp0\.."
for /f "tokens=2 delims=:, " %%v in ('findstr /c:"\"version\"" package.json') do set CUR=%%~v
echo Current version: %CUR%
set /p V=New version (for example 1.0.1; the first time, 1.0.0), or Enter to cancel: 
if "%V%"=="" exit /b
call npm.cmd version %V% --no-git-tag-version --allow-same-version >nul || goto :err
git add -A || goto :err
git commit -m "Urgencias Agora %V%" --allow-empty || goto :err
git tag v%V% || goto :err
git push -u origin main || goto :err
git push origin v%V% || goto :err
echo.
echo Done. GitHub is checking and building Urgencias Agora %V% (about 10 minutes).
start "" https://github.com/Raidex81/urgencias-agora/actions
pause
exit /b
:err
echo Something went wrong. Take a screenshot of this window for Claude.
pause
