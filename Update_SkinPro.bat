@echo off

setlocal
git -C "%~dp0." pull --ff-only

if not "%errorlevel%"=="0" goto pull_failed
rem Keep the header above the same length as the original five-line updater.
rem cmd may resume here after the old git pull replaces this file on disk.

cd /d "%~dp0src" || goto setup_failed
call scripts\windows-setup.cmd
if not "%errorlevel%"=="0" goto setup_failed

echo.
echo SkinPro is up to date. You can open Run_SkinPro.bat now.
pause
exit /b 0

:pull_failed
echo.
echo SkinPro could not download the update. Check the Git message above.
echo Setup was skipped. Please try Update_SkinPro.bat again.
pause
exit /b 1

:setup_failed
echo.
echo Setup did not finish. Close the SkinPro server, check your connection,
echo and try Update_SkinPro.bat again. If it fails again, share the error above.
pause
exit /b 1
