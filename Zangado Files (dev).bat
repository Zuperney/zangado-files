@echo off
setlocal
title Zangado Files - dev
cd /d "%~dp0"

rem Abre o app em modo desenvolvimento: recarrega sozinho ao editar o codigo.
rem A janela do console precisa ficar aberta enquanto o app roda.

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js nao encontrado. Instale em https://nodejs.org e rode de novo.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo  Primeira execucao: instalando dependencias. Isso demora alguns minutos.
  echo.
  call npm install --no-audit --no-fund
  call npm approve-scripts electron esbuild >nul 2>nul
  call npm rebuild electron esbuild
)

call npm run dev
pause
