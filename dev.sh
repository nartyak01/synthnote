#!/bin/bash
# Chạy Backend (port 8000) và Frontend (port 3000) cùng lúc.
# Ctrl+C sẽ tắt cả hai.

ROOT="$(cd "$(dirname "$0")" && pwd)"

cleanup() {
    echo ""
    echo "Shutting down..."
    kill "$BE_PID" "$FE_PID" 2>/dev/null
    wait "$BE_PID" "$FE_PID" 2>/dev/null
    exit 0
}
trap cleanup INT TERM

echo "[BE] Starting backend on http://localhost:8000 ..."
"$ROOT/.venv/bin/uvicorn" src.main:app --reload --host 0.0.0.0 --port 8000 2>&1 | sed 's/^/[BE] /' &
BE_PID=$!

echo "[FE] Starting frontend on http://localhost:3000 ..."
cd "$ROOT/frontend" && npm run dev 2>&1 | sed 's/^/[FE] /' &
FE_PID=$!

wait "$BE_PID" "$FE_PID"
