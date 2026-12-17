#!/bin/zsh
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/src" || exit 1
if ! command -v node >/dev/null; then
  echo "Install Node.js 24 LTS, then run npm ci in the src folder." >&2
  exit 1
fi
node scripts/check-node.cjs || exit 1
npm run dev & DEV_PID=$!

until curl -s http://localhost:3000 >/dev/null; do
  sleep 0.5
done

open -a "Google Chrome" "http://localhost:3000"
wait $DEV_PID
