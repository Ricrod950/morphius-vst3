@echo off
setlocal enabledelayedexpansion

echo ========================================================
echo   DJ MORPHIUS VST - Instalador para FL Studio (Win 11)
echo   Designed by RMUSIC - All Rights Reserved
echo ========================================================
echo.

:: Verificar permisos de administrador y elevar si hace falta
net session >nul 2>&1
if errorlevel 1 (
  echo Solicitando permisos de Administrador para copiar a Archivos de Programa...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b 0
)

set "SRC=%~dp0DJ Morphius VST.vst3"
set "DST_ROOT=C:\Program Files\Common Files\VST3"
set "DST=%DST_ROOT%\DJ Morphius VST.vst3"

if not exist "%SRC%\Contents\x86_64-win\DJ Morphius VST.vst3" (
  echo [ERROR] No se encontro la carpeta completa "DJ Morphius VST.vst3" junto a este instalador.
  echo Asegurate de DESCOMPRIMIR todo el archivo ZIP antes de ejecutar este instalador.
  pause
  exit /b 1
)

if not exist "%DST_ROOT%" mkdir "%DST_ROOT%"
if exist "%DST%" rmdir /S /Q "%DST%"

echo Copiando DJ Morphius VST.vst3 a "%DST_ROOT%"...
xcopy "%SRC%" "%DST%\" /E /I /Y >nul
if errorlevel 1 (
  echo [ERROR] No se pudo copiar el plugin. Verifica los permisos e intenta de nuevo.
  pause
  exit /b 1
)

echo.
echo ========================================================
echo   INSTALACION COMPLETADA CON EXITO!
echo ========================================================
echo Instalado en:
echo   %DST%
echo.
echo Ahora en FL Studio:
echo   1. Ve a Options -^> Manage plugins
echo   2. Marca: "Rescan previously verified plugins"
echo      y "Rescan plugins with errors"
echo   3. Haz clic en "Find installed plugins"
echo   4. Busca "DJ Morphius VST" y agregalo al Channel Rack!
echo ========================================================
echo.
pause
