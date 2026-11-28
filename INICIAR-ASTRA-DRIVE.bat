@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title Astra Drive - Lanzador
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro npm. Instala Node.js 22 o superior.
  pause
  exit /b 1
)

rem Gestor de versiones: la estable es la compilacion portable anterior a las copias.
set "VERSION_DIR=%~dp0versiones"
set "VERSION_FILE=%VERSION_DIR%\version.txt"
if not exist "%VERSION_DIR%" mkdir "%VERSION_DIR%"
set "ASTRA_VERSION="
if exist "%VERSION_FILE%" set /p "ASTRA_VERSION=" < "%VERSION_FILE%"
if /i "!ASTRA_VERSION!"=="ESTABLE" set "ASTRA_VERSION=estable"
if /i "!ASTRA_VERSION!"=="NUEVA" set "ASTRA_VERSION=nueva"
if /i "!ASTRA_VERSION!"=="V3" set "ASTRA_VERSION=v3"
if not "!ASTRA_VERSION!"=="estable" if not "!ASTRA_VERSION!"=="nueva" if not "!ASTRA_VERSION!"=="v3" set "ASTRA_VERSION=nueva"

:menu
cls
echo.
echo   ============================================
echo    A S T R A   D R I V E
echo   ============================================
echo.
if /i "!ASTRA_VERSION!"=="estable" (
  echo   Version activa: ESTABLE 1.0.0 - sin Copias de seguridad
) else if /i "!ASTRA_VERSION!"=="v3" (
  echo   Version activa: V3 - Copias de seguridad + copia del dispositivo
) else (
  echo   Version activa: NUEVA - con Copias de seguridad y bandeja
)
echo.
echo   [1] Abrir en navegador (segun version activa)
echo   [2] Abrir app de Electron (segun version activa)
echo   [3] Crear instalador .exe (siempre la nueva)
echo   [4] Crear carpeta portable (siempre la nueva)
echo   [5] Instalar / actualizar dependencias
echo   [6] Gestionar versiones (estable / nueva / v3)
echo   [7] Salir
echo.
set "opcion="
set /p "opcion=Elige una opcion [1-7]: "
if /i "!opcion!"=="1" goto web
if /i "!opcion!"=="2" goto electron_dev
if /i "!opcion!"=="3" goto electron_build
if /i "!opcion!"=="4" goto electron_dir
if /i "!opcion!"=="5" goto dependencias
if /i "!opcion!"=="6" goto versiones
if /i "!opcion!"=="7" goto salir
goto menu

:versiones
cls
echo.
echo   ============================================
echo    GESTOR DE VERSIONES
echo   ============================================
echo.
echo   ESTABLE 1.0.0 - sin Copias de seguridad
echo     Ya compilada: release\win-unpacked\Astra Drive.exe
echo   NUEVA - con Copias de seguridad, bandeja y carpetas recordadas
echo     Codigo fuente actual de esta carpeta
echo   V3 - NUEVA + copia de todo el dispositivo salvo la carpeta del SO
echo     Codigo fuente actual con la copia tipo iCloud activada
echo.
if /i "!ASTRA_VERSION!"=="estable" (
  echo   Activa: ESTABLE
) else if /i "!ASTRA_VERSION!"=="v3" (
  echo   Activa: V3
) else (
  echo   Activa: NUEVA
)
echo.
echo   [1] Usar ESTABLE como version activa
echo   [2] Usar NUEVA como version activa
echo   [3] Usar V3 como version activa
echo   [4] Abrir ESTABLE ahora en Electron
echo   [5] Abrir ESTABLE ahora en navegador
echo   [6] Ver que incluye cada una
echo   [7] Volver al menu principal
echo.
set "opcion="
set /p "opcion=Elige una opcion [1-7]: "
if /i "!opcion!"=="1" goto set_estable
if /i "!opcion!"=="2" goto set_nueva
if /i "!opcion!"=="3" goto set_v3
if /i "!opcion!"=="4" goto open_estable
if /i "!opcion!"=="5" goto web_estable
if /i "!opcion!"=="6" goto version_detail
if /i "!opcion!"=="7" goto menu
goto versiones

:set_estable
if not exist "%~dp0release\win-unpacked\Astra Drive.exe" goto no_estable
set "ASTRA_VERSION=estable"
> "%VERSION_FILE%" echo(estable
echo.
echo [OK] Version activa: ESTABLE 1.0.0 - sin Copias de seguridad.
pause
goto menu

:set_nueva
if not exist "src\components\Backups\BackupsView.tsx" goto no_nueva
set "ASTRA_VERSION=nueva"
> "%VERSION_FILE%" echo(nueva
echo.
echo [OK] Version activa: NUEVA - con Copias de seguridad.
pause
goto menu

:set_v3
if not exist "src\config\version.ts" goto no_v3
if not exist "src\components\Backups\BackupsView.tsx" goto no_v3
set "ASTRA_VERSION=v3"
> "%VERSION_FILE%" echo(v3
echo.
echo [OK] Version activa: V3 - con Copias de seguridad y copia del dispositivo.
echo      La copia del dispositivo requiere abrir la app con la opcion 2.
pause
goto menu

:open_estable
if not exist "%~dp0release\win-unpacked\Astra Drive.exe" goto no_estable
echo.
echo Abriendo la version ESTABLE (sin copias) desde la carpeta portable...
start "" "%~dp0release\win-unpacked\Astra Drive.exe"
goto menu

:version_detail
cls
echo.
echo ESTABLE 1.0.0 - version publicada antes de las copias de seguridad.
echo   Incluye: webhooks de Discord, Cuentas Astra, reproductor, enlaces/QR,
echo   cache local, 8 vistas, Electron y backup local del catalogo.
echo   NO incluye: seccion Copias de seguridad ni programador en bandeja.
echo.
echo NUEVA - version de desarrollo actual.
echo   Anade: seccion Copias de seguridad, intervalos configurables, progreso,
echo   historial, ejecucion con el modal cerrado y ventana oculta en la bandeja.
echo.
echo V3 - misma interfaz que la NUEVA con la copia del dispositivo activada.
echo   Copia todo lo accesible de cada unidad salvo la carpeta del sistema
echo   (C:\Windows en Windows) y los archivos bloqueados por el SO.
echo   Funcion tipo iCloud: automatica, incremental, conserva las ultimas N
echo   copias y sigue corriendo con la ventana en la bandeja.
echo   Solo se habilita al abrir la app desde este lanzador con V3 activa.
echo.
pause
goto versiones

:no_estable
echo.
echo [ERROR] No se encontro la version estable portable.
echo         Esperaba: release\win-unpacked\Astra Drive.exe
echo         Sin esa carpeta no se puede abrir la estable sin recompilarla.
pause
goto menu

:no_nueva
echo.
echo [ERROR] No se encontro el codigo de la version nueva.
echo         Esperaba: src\components\Backups\BackupsView.tsx
pause
goto menu

:no_v3
echo.
echo [ERROR] No se encontro el codigo de la V3.
echo         Esperaba: src\config\version.ts y src\components\Backups\BackupsView.tsx
pause
goto menu

:apply_version_env
rem %~1 = web | electron. La copia del dispositivo solo existe en Electron:
rem compilar/arrancar el navegador con v3 mostraria una opcion que no puede funcionar.
if /i "%~1"=="web" (
  set "VITE_ASTRA_VERSION=nueva"
  exit /b 0
)
if /i "!ASTRA_VERSION!"=="v3" (
  set "VITE_ASTRA_VERSION=v3"
) else (
  set "VITE_ASTRA_VERSION=nueva"
)
exit /b 0

:ensure_deps
if not exist "node_modules" goto install_all
if not exist "node_modules\electron" goto install_all
if not exist "node_modules\electron-builder" goto install_all
exit /b 0

:install_all
echo.
echo [DEPS] Instalando dependencias por primera vez...
call npm install
if errorlevel 1 exit /b 1
exit /b 0

:read_port
set "ASTRA_PORT="
if exist ".env.local" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env.local") do (
    set "PORT_NAME=%%A"
    set "PORT_NAME=!PORT_NAME: =!"
    if /i "!PORT_NAME!"=="PORT" if not defined ASTRA_PORT set "ASTRA_PORT=%%B"
  )
)
if defined ASTRA_PORT set "ASTRA_PORT=!ASTRA_PORT: =!"
if defined ASTRA_PORT set "ASTRA_PORT=!ASTRA_PORT:"=!"
if not defined ASTRA_PORT set "ASTRA_PORT=!PORT!"
if not defined ASTRA_PORT set "ASTRA_PORT=3000"

rem El puerto debe ser solo digitos y estar entre 1 y 65535 antes de usarlo.
set "ASTRA_PORT_BAD=!ASTRA_PORT!"
for %%D in (0 1 2 3 4 5 6 7 8 9) do if defined ASTRA_PORT_BAD set "ASTRA_PORT_BAD=!ASTRA_PORT_BAD:%%D=!"
if not defined ASTRA_PORT goto bad_port
if defined ASTRA_PORT_BAD goto bad_port
set "ASTRA_PORT_NUM=!ASTRA_PORT!"
for /L %%Z in (1,1,32) do if defined ASTRA_PORT_NUM if "!ASTRA_PORT_NUM:~0,1!"=="0" set "ASTRA_PORT_NUM=!ASTRA_PORT_NUM:~1!"
if not defined ASTRA_PORT_NUM goto bad_port
if not "!ASTRA_PORT_NUM:~5,1!"=="" goto bad_port
set "PORT_NUM="
set /a "PORT_NUM=!ASTRA_PORT_NUM!" 2>nul
if not defined PORT_NUM goto bad_port
if !PORT_NUM! LSS 1 goto bad_port
if !PORT_NUM! GTR 65535 goto bad_port
goto :eof

:web
if /i "!ASTRA_VERSION!"=="estable" goto web_estable
call :ensure_deps
if errorlevel 1 goto error
call :apply_version_env web
if not exist ".env.local" (
  echo [AVISO] No hay .env.local: no habra webhook precargado.
  echo         Pegalo despues en Cuenta -^> Anadir webhook.
)
call :read_port
if /i "!ASTRA_VERSION!"=="v3" echo [AVISO] La copia del dispositivo requiere Electron: abre la opcion 2.
echo.
echo Preparando la version NUEVA en http://127.0.0.1:!ASTRA_PORT! ...
if "!ASTRA_NO_BROWSER!"=="1" goto web_no_browser
rem ASTRA_PORT ya es solo digitos; se pasa al waiter como variable de entorno.
start "" /b powershell -NoProfile -Command "$u='http://127.0.0.1:'+$env:ASTRA_PORT; $ok=$false; for($i=0; $i -lt 60; $i++){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop; if($r.StatusCode -ge 200 -and $r.StatusCode -lt 400){ $ok=$true; break } } catch {}; Start-Sleep -Milliseconds 800 }; if($ok){ Start-Process $u } else { Write-Host ('[ERROR] El servidor no respondio en el puerto '+$env:ASTRA_PORT+' tras ~50s. Revisa si el puerto esta ocupado y los errores de npm run dev.') }"
:web_no_browser
echo Arrancando Vite y el proxy de Discord (npm run dev)...
echo Pulsa Ctrl+C para detener el servidor.
echo.
call npm run dev
if errorlevel 1 goto error
echo.
pause
goto menu

:web_estable
if not exist "%~dp0release\win-unpacked\resources\app\dist-server\server.cjs" goto no_estable
if not exist "%~dp0release\win-unpacked\resources\app\dist\index.html" goto no_estable
call :read_port
echo.
echo Preparando la version ESTABLE (sin copias) en http://127.0.0.1:!ASTRA_PORT! ...
if "!ASTRA_NO_BROWSER!"=="1" goto web_estable_no_browser
start "" /b powershell -NoProfile -Command "$u='http://127.0.0.1:'+$env:ASTRA_PORT; $ok=$false; for($i=0; $i -lt 60; $i++){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop; if($r.StatusCode -ge 200 -and $r.StatusCode -lt 400){ $ok=$true; break } } catch {}; Start-Sleep -Milliseconds 800 }; if($ok){ Start-Process $u } else { Write-Host ('[ERROR] El servidor no respondio en el puerto '+$env:ASTRA_PORT+' tras ~50s. Revisa si el puerto esta ocupado y los errores del servidor estable.') }"
:web_estable_no_browser
echo Arrancando el servidor incluido en la version estable...
echo Pulsa Ctrl+C para detenerlo.
echo.
set "ASTRA_OLD_PORT=!PORT!"
set "ASTRA_OLD_DIST=!ASTRA_DIST_DIR!"
set "ASTRA_OLD_DATA=!ASTRA_DATA_DIR!"
set "PORT=!ASTRA_PORT!"
set "ASTRA_DIST_DIR=%~dp0release\win-unpacked\resources\app\dist"
set "ASTRA_DATA_DIR=%~dp0.astra-data"
node "%~dp0release\win-unpacked\resources\app\dist-server\server.cjs"
set "ASTRA_NODE_ERROR=!errorlevel!"
set "PORT=!ASTRA_OLD_PORT!"
if not defined ASTRA_OLD_PORT set "PORT="
set "ASTRA_DIST_DIR=!ASTRA_OLD_DIST!"
if not defined ASTRA_OLD_DIST set "ASTRA_DIST_DIR="
set "ASTRA_DATA_DIR=!ASTRA_OLD_DATA!"
if not defined ASTRA_OLD_DATA set "ASTRA_DATA_DIR="
if not "!ASTRA_NODE_ERROR!"=="0" goto error
echo.
pause
goto menu

:bad_port
echo.
echo [ERROR] El puerto configurado no es valido: "!ASTRA_PORT!".
echo         Debe contener solo digitos y estar entre 1 y 65535.
echo         Revisa PORT en .env.local o la variable de entorno PORT.
pause
goto menu

:electron_dev
if /i "!ASTRA_VERSION!"=="estable" goto open_estable
call :ensure_deps
if errorlevel 1 goto error
call :apply_version_env
set "VERSION_NAME=NUEVA"
if /i "!ASTRA_VERSION!"=="v3" set "VERSION_NAME=V3"
echo.
echo [1/3] Compilando la interfaz de la version !VERSION_NAME!...
call npm run build
if errorlevel 1 goto error
echo [2/3] Compilando el servidor local...
call npm run build:server
if errorlevel 1 goto error
echo [3/3] Abriendo la version !VERSION_NAME! en Electron...
call npm run electron:dev
if errorlevel 1 goto error
goto menu

:electron_build
call :ensure_deps
if errorlevel 1 goto error
set "VITE_ASTRA_VERSION=nueva"
echo.
echo Compilando el instalador de Windows de la version NUEVA...
call npm run electron:build
if errorlevel 1 goto error
echo.
echo [OK] El instalador esta en la carpeta "release".
echo      Instalador: release\AstraDrive-Setup-1.0.0-x64.exe
echo      Si quieres una carpeta portable, elige la opcion 4.
pause
goto menu

:electron_dir
call :ensure_deps
if errorlevel 1 goto error
set "VITE_ASTRA_VERSION=nueva"
echo.
echo Compilando la carpeta portable de la version NUEVA...
call npm run electron:dir
if errorlevel 1 goto error
echo.
echo [OK] Ejecutable: release\win-unpacked\Astra Drive.exe
pause
goto menu

:dependencias
echo.
echo Instalando / actualizando dependencias...
call npm install
if errorlevel 1 goto error
echo [OK] Dependencias listas.
pause
goto menu

:error
echo.
echo [ERROR] No se pudo completar la operacion. Revisa el mensaje de arriba.
pause
goto menu

:salir
endlocal
exit /b 0
