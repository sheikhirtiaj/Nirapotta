#!/bin/sh
set -eu
MOCK_PID=""
APP_PID=""

cleanup() {
  if [ -n "$APP_PID" ]; then kill "$APP_PID" 2>/dev/null || true; fi
  if [ -n "$MOCK_PID" ]; then kill "$MOCK_PID" 2>/dev/null || true; fi
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

if [ "${APPLINK_MODE:-mock}" = "mock" ]; then
  echo "Starting local AppLink mock for demonstration mode..."
  node scripts/mock-applink.mjs &
  MOCK_PID=$!
fi

npm run start -- -H 0.0.0.0 &
APP_PID=$!
wait "$APP_PID"
