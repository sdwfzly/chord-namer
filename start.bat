@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "PORT=8765"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo 未找到 Python 3。请直接双击 index.html 用 Chrome 打开，或安装 Python 3 后再运行本脚本。
  pause
  exit /b 1
)

echo 正在启动 Chord Namer 本地服务（端口 %PORT%）...
start "Chord Namer Server" cmd /k %PY% -m http.server %PORT% --bind 127.0.0.1
timeout /t 1 /nobreak >nul
start "" "http://127.0.0.1:%PORT%/index.html"
endlocal
