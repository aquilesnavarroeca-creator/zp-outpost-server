@echo off
title Zombie Plague Outpost - Servidor
chcp 65001 >nul
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Abri primero "Instalar.bat".
  pause
  exit /b 1
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=15)?0:1)"
if errorlevel 1 (
  echo Tu Node.js es muy viejo. Abri "Instalar.bat" para actualizarlo.
  pause
  exit /b 1
)
if not exist "node_modules\ws\package.json" (
  echo Falta un componente. Abri primero "Instalar.bat".
  pause
  exit /b 1
)
node iniciar.mjs
echo.
echo El servidor esta apagado.
pause
