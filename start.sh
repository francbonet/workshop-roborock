#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

echo "🤖 Arrencant Roborock server..."

if [[ -f .venv/bin/activate ]]; then
  echo "🐍 Activant Python venv"
  # shellcheck disable=SC1091
  source .venv/bin/activate
else
  echo "⚠️  Python venv no trobat: $ROOT_DIR/.venv"
fi

if [[ -f .env ]]; then
  echo "🔐 Carregant .env"
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
else
  echo "⚠️  .env no trobat; s'usaran els valors per defecte"
fi

cleanup() {
  [[ -n "${CAFFEINATE_PID:-}" ]] && kill "$CAFFEINATE_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if command -v caffeinate >/dev/null 2>&1; then
  echo "☕ Activant caffeinate"
  caffeinate -dimsu &
  CAFFEINATE_PID=$!
else
  echo "⚠️  caffeinate no disponible; el Mac pot entrar en repòs"
fi

echo "🟢 Arrencant Node server"
node server.js
