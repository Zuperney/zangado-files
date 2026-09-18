@echo off
setlocal
title Zangado Files
cd /d "%~dp0"

rem Atalho para abrir o app com duplo clique.
rem Na primeira vez ele instala e compila sozinho; depois abre direto.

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
  rem Os postinstall do electron e do esbuild baixam os binarios da plataforma.
  rem Sem eles o app nao abre.
  call npm approve-scripts electron esbuild >nul 2>nul
  call npm rebuild electron esbuild
)

if not exist "out\main\index.js" (
  echo.
  echo  Compilando o app...
  echo.
  call npx electron-vite build
  if errorlevel 1 (
    echo.
    echo  A compilacao falhou. Veja as mensagens acima.
    echo.
    pause
    exit /b 1
  )
)

start "" "node_modules\electron\dist\electron.exe" .
exit /b 0
