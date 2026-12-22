@echo off
title Zombie Plague Outpost - Instalar
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs"
echo === Instalacion del servidor (una sola vez) ===
echo.

echo [1/3] Node.js
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=15)?0:1)" >nul 2>nul
if not errorlevel 1 goto nodelisto
echo Lo instalo con winget, el instalador de Windows. Puede pedirte permiso.
winget install --exact --id OpenJS.NodeJS.LTS --source winget --accept-source-agreements --accept-package-agreements
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=15)?0:1)" >nul 2>nul
if not errorlevel 1 goto nodelisto
echo.
echo No pude instalar Node.js. Bajalo de https://nodejs.org (boton LTS), instalalo y volve a abrir este archivo.
goto fallo
:nodelisto
echo Listo.
echo.

echo [2/3] Componente de conexiones
if exist "node_modules\ws\package.json" goto wslisto
call npm ci --no-audit --no-fund
if errorlevel 1 (
  echo No pude descargarlo. Revisa internet y volve a abrir este archivo.
  goto fallo
)
:wslisto
echo Listo.
echo.

echo [3/3] Cloudflare Tunnel (la direccion para tus amigos)
if exist "cloudflared.exe" goto tunellisto
curl.exe -fL --retry 3 -o cloudflared.tmp https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
if errorlevel 1 (
  if exist cloudflared.tmp del cloudflared.tmp
  echo No pude descargarlo. Revisa internet y volve a abrir este archivo.
  goto fallo
)
ren cloudflared.tmp cloudflared.exe
:tunellisto
echo Listo.
echo.
echo Todo instalado. Ahora abri "Iniciar servidor.bat".
pause
exit /b 0

:fallo
echo.
pause
exit /b 1
