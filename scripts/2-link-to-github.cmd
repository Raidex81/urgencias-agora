@echo off
rem One time only: puts this folder on GitHub as github.com/Raidex81/urgencias-agora.
rem First create the repository on GitHub: github.com/new, name "urgencias-agora", Public, and
rem leave "Add a README" unticked (it must be empty). Then double-click this file.
cd /d "%~dp0\.."
if exist .git (
  echo This folder is already connected to GitHub. Making sure the code is uploaded...
  git push -u origin main || goto :err
  git remote -v
  pause
  exit /b
)
git init -b main || goto :err
git add -A || goto :err
git commit -m "Urgencias Agora 1.0.0: the emergency services of the public hospitals" || goto :err
git remote add origin https://github.com/Raidex81/urgencias-agora.git || goto :err
git push -u origin main || goto :err
echo.
echo Connected and uploaded. Next: 3-publish-new-version.cmd, with version 1.0.0.
pause
exit /b
:err
echo Something went wrong. Take a screenshot of this window for Claude.
pause
