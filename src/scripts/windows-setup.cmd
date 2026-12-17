@echo off
rem Called from src in the launcher's setlocal scope. Keep PATH for npm and Next.
rem Let Windows PowerShell find its built-in modules even when started from PowerShell 7.
set "PSModulePath="
node.exe -e "require('./scripts/check-node.cjs'); if (process.arch !== 'x64') process.exit(1)" >nul 2>&1 || goto portable
where npm.cmd >nul 2>&1
if not errorlevel 1 goto packages

:portable
if not defined LOCALAPPDATA (
  echo Cannot find the Windows local application data folder.
  exit /b 1
)
rem The image processing package in our lockfile needs an x64 runtime on Windows.
set "NODE_RELEASE=node-v24.24.0-win-x64"
set "NODE_HOME=%LOCALAPPDATA%\SkinPro\%NODE_RELEASE%"
if not exist "%NODE_HOME%\node.exe" (
  call :install_node || exit /b 1
)
set "PATH=%NODE_HOME%;%PATH%"
node.exe scripts\check-node.cjs
if not "%errorlevel%"=="0" (
  echo Windows could not run SkinPro's copy of Node.js. Ask for an approved Node.js 24 installation.
  exit /b 1
)

:packages
node.exe scripts\windows-deps.cjs
exit /b %errorlevel%

:install_node
setlocal
echo Setting up Node.js 24 for SkinPro. This may take a few minutes.
set "STAGE=%LOCALAPPDATA%\SkinPro\setup-%RANDOM%-%RANDOM%"
mkdir "%STAGE%" || exit /b 1
set "ARCHIVE=%STAGE%\node.zip"
rem Official digest from https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
set "EXPECTED_SHA=97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
"%SystemRoot%\System32\curl.exe" --fail --location --proto "=https" --retry 2 --connect-timeout 20 --max-time 300 --output "%ARCHIVE%" "https://nodejs.org/dist/v24.24.0/%NODE_RELEASE%.zip"
if not "%errorlevel%"=="0" goto install_failed
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; if ((Get-FileHash -LiteralPath $env:ARCHIVE -Algorithm SHA256).Hash -ne $env:EXPECTED_SHA) { Write-Error 'Node.js download failed verification.' }"
if not "%errorlevel%"=="0" goto install_failed
"%SystemRoot%\System32\tar.exe" -xf "%ARCHIVE%" -C "%STAGE%"
if not "%errorlevel%"=="0" goto install_failed
if not exist "%STAGE%\%NODE_RELEASE%\npm.cmd" goto install_failed
"%STAGE%\%NODE_RELEASE%\node.exe" scripts\check-node.cjs
if not "%errorlevel%"=="0" goto install_failed
move "%STAGE%\%NODE_RELEASE%" "%NODE_HOME%" >nul || goto install_failed
rmdir /s /q "%STAGE%"
exit /b 0

:install_failed
echo Could not set up the verified Node.js download for SkinPro.
rmdir /s /q "%STAGE%"
exit /b 1
