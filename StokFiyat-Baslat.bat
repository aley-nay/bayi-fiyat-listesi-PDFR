@echo off
setlocal
title StokFiyat
cd /d "%~dp0"
node.exe -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 veya daha yeni bir surum kurun. https://nodejs.org/
  pause
  exit /b 1
)
node.exe yerel-sunucu.js
if errorlevel 1 pause
