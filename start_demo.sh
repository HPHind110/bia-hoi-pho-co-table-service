#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIST="$ROOT_DIR/frontend/dist"
VENV_DIR="$BACKEND_DIR/.venv"

if [ ! -x "$VENV_DIR/bin/python" ]; then
  echo "Tạo môi trường Python ảo tại $VENV_DIR ..."
  python3 -m venv "$VENV_DIR"
  "$VENV_DIR/bin/pip" install --upgrade pip
  "$VENV_DIR/bin/pip" install -r "$BACKEND_DIR/requirements.txt"
fi

export FRONTEND_DIR="$FRONTEND_DIST"
export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-8000}"

echo "Đang khởi động hệ thống tại http://localhost:${PORT}/ ..."
echo "Tài khoản mẫu (mật khẩu 123456): waiter_demo, kitchen_demo, bar_demo, cashier_demo, manager_demo"
cd "$BACKEND_DIR"
exec "$VENV_DIR/bin/python" run.py
