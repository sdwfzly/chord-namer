#!/bin/bash
# Chord Namer 一键启动（macOS）
cd "$(dirname "$0")" || exit 1

PORT=8765
while lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done

if command -v python3 >/dev/null 2>&1; then
  PY=python3
elif command -v python >/dev/null 2>&1; then
  PY=python
else
  echo "未找到 Python 3。请直接双击 index.html 用 Chrome 打开，或安装 Python 3 后再运行本脚本。"
  read -r -p "按回车退出…" _
  exit 1
fi

URL="http://127.0.0.1:$PORT/index.html"
echo "Chord Namer 本地服务已启动：$URL"
echo "保持本窗口打开；按 Ctrl+C 可停止服务。"
echo

(
  sleep 1
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -a "Google Chrome" "$URL"
  else
    open "$URL"
  fi
) &

exec "$PY" -m http.server "$PORT" --bind 127.0.0.1
