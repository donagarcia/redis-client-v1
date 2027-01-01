#!/usr/bin/env bash
# One-command local workspace: Redis in Docker, API on :5195, UI on :5174.
# Ctrl+C stops the API and removes the throwaway Redis container.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

for cmd in docker dotnet node npm curl; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required command: $cmd" >&2
    exit 1
  fi
done

if [ ! -d web/node_modules ]; then
  echo "==> Installing web dependencies (first run only)"
  npm --prefix web install
fi

echo "==> Starting Redis on localhost:6379"
docker rm -f redis-client-test >/dev/null 2>&1 || true
docker run --rm -d --name redis-client-test -p 6379:6379 redis:7 >/dev/null

API_LOG="$(mktemp)"
cleanup() {
  if [ -n "${API_PID:-}" ] && kill -0 "$API_PID" >/dev/null 2>&1; then
    kill "$API_PID" >/dev/null 2>&1 || true
    wait "$API_PID" >/dev/null 2>&1 || true
  fi
  docker rm -f redis-client-test >/dev/null 2>&1 || true
  rm -f "$API_LOG"
}
trap cleanup EXIT INT TERM

echo "==> Starting API on http://localhost:5195"
dotnet run --project src/RedisClient.Api --urls http://localhost:5195 >"$API_LOG" 2>&1 &
API_PID=$!

for _ in $(seq 1 90); do
  if curl -sf http://localhost:5195/health >/dev/null 2>&1; then
    break
  fi
  if ! kill -0 "$API_PID" >/dev/null 2>&1; then
    echo "API exited during startup:" >&2
    cat "$API_LOG" >&2
    exit 1
  fi
  sleep 1
done

if ! curl -sf http://localhost:5195/health >/dev/null 2>&1; then
  echo "API did not become healthy on :5195:" >&2
  cat "$API_LOG" >&2
  exit 1
fi

echo "==> Starting UI on http://localhost:5174"
echo "    Connect with host localhost, port 6379 (try environment Stage/QA)."
cd web
npm run dev
