@echo off
setlocal enabledelayedexpansion

echo ==================================================
echo   MORPHIUS VST3 - Compilador para Windows 11 (x64)
echo ==================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js. Instalalo desde https://nodejs.org/
  exit /b 1
)

where cmake >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro CMake. Instalalo o abre Developer PowerShell for VS 2022.
  exit /b 1
)

echo.
echo [1/3] Compilando interfaz 3D (Three.js + Vite)...
pushd ui
call npm install
if errorlevel 1 exit /b 1
call npm run build
if errorlevel 1 exit /b 1
popd

echo.
echo [2/3] Configurando proyecto JUCE 8 con Visual Studio 2022...
cmake -B build -G "Visual Studio 17 2022" -A x64
if errorlevel 1 exit /b 1

echo.
echo [3/3] Compilando Morphius.vst3 y Standalone (Release)...
cmake --build build --config Release --target Morphius_VST3 Morphius_Standalone --parallel
if errorlevel 1 exit /b 1

echo.
echo ==================================================
echo   COMPILACION COMPLETA!
echo ==================================================
echo VST3 generado en:
echo   build\Morphius_artefacts\Release\VST3\Morphius.vst3
echo.
echo Para instalar en FL Studio (Windows 11):
echo   Copia toda la carpeta Morphius.vst3 a:
echo   C:\Program Files\Common Files\VST3\
echo ==================================================
pause

