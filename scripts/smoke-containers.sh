#!/usr/bin/env bash
# Smoke test the production container stack end to end.
#
# Starts compose.prod.yml under an isolated project name, attaches an ephemeral
# Redis container to its internal network, and exercises the UI, nginx proxy,
# host filtering, and Redis operations through http://127.0.0.1:8080.
#
# Environment:
#   SMOKE_SKIP_BUILD=1   use images that were already built/loaded locally
#   SMOKE_PROJECT=name   compose project name (default redis-client-smoke)
#   SMOKE_REDIS_IMAGE    Redis image (default redis:7.4-alpine)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

for cmd in docker curl python3; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "FAIL: '$cmd' is required but was not found on PATH." >&2
    exit 1
  }
done

PROJECT="${SMOKE_PROJECT:-redis-client-smoke}"
case "$PROJECT" in
  ""|*[!a-z0-9_-]*) echo "FAIL: SMOKE_PROJECT must match [a-z0-9_-]+." >&2; exit 1 ;;
esac

BASE_URL="http://127.0.0.1:8080"
REDIS_NAME="${PROJECT}-redis"
REDIS_IMAGE="${SMOKE_REDIS_IMAGE:-redis:7.4-alpine}"
API_IMAGE="${API_IMAGE:-redis-client-api:local}"
WEB_IMAGE="${WEB_IMAGE:-redis-client-web:local}"
NETWORK="${PROJECT}_backend"
COMPOSE=(docker compose -p "$PROJECT" -f compose.prod.yml)

TMP="$(mktemp -d)"
cleanup() {
  local exit_code=$?
  trap - EXIT
  set +e
  if [ "$exit_code" -ne 0 ]; then
    echo "--- docker compose ps ---" >&2
    "${COMPOSE[@]}" ps >&2
    echo "--- api logs (last 80 lines) ---" >&2
    "${COMPOSE[@]}" logs --tail=80 api >&2
    echo "--- web logs (last 80 lines) ---" >&2
    "${COMPOSE[@]}" logs --tail=80 web >&2
  fi
  docker rm -f "$REDIS_NAME" >/dev/null 2>&1
  "${COMPOSE[@]}" down --remove-orphans >/dev/null 2>&1
  rm -rf "$TMP"
  exit "$exit_code"
}
trap cleanup EXIT

log() { printf '==> %s\n' "$*"; }
die() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }

assert_json() {
  # assert_json <file> <python expression using d>
  python3 - "$1" "$2" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as f:
    d = json.load(f)
ok = eval(sys.argv[2], {"__builtins__": {}}, {"d": d})
if not ok:
    raise SystemExit(f"assertion failed: {sys.argv[2]}\nresponse: {json.dumps(d, indent=2)}")
PY
}

post_json() {
  # post_json <path> <json body> <output file>
  curl -fsS -X POST "${BASE_URL}$1" \
    -H 'Content-Type: application/json' \
    --data "$2" \
    -o "$3"
}

# The smoke client connects over loopback, so allow only those host names.
# This also lets us verify that requests for unknown hosts are rejected.
export ALLOWED_HOSTS="127.0.0.1;localhost"

if [ "${SMOKE_SKIP_BUILD:-0}" = "1" ]; then
  docker image inspect "$API_IMAGE" >/dev/null 2>&1 || die "missing image $API_IMAGE (unset SMOKE_SKIP_BUILD to build it)"
  docker image inspect "$WEB_IMAGE" >/dev/null 2>&1 || die "missing image $WEB_IMAGE (unset SMOKE_SKIP_BUILD to build it)"
  log "Starting production stack (project: $PROJECT, prebuilt images)"
  "${COMPOSE[@]}" up -d --no-build
else
  log "Starting production stack (project: $PROJECT, building images)"
  "${COMPOSE[@]}" up -d --build
fi

if ! docker image inspect "$REDIS_IMAGE" >/dev/null 2>&1; then
  log "Pulling $REDIS_IMAGE"
  docker pull "$REDIS_IMAGE" >/dev/null
fi

log "Starting ephemeral Redis ($REDIS_IMAGE) on $NETWORK"
docker rm -f "$REDIS_NAME" >/dev/null 2>&1 || true
docker run -d --rm --name "$REDIS_NAME" --network "$NETWORK" "$REDIS_IMAGE" >/dev/null

log "Waiting for the stack to become healthy"
healthy=0
for ((attempt = 1; attempt <= 60; attempt++)); do
  status="$(curl -sS -o "$TMP/health.json" -w '%{http_code}' "$BASE_URL/health" || true)"
  if [ "$status" = "200" ]; then
    healthy=1
    break
  fi
  sleep 2
done
[ "$healthy" = "1" ] || die "/health did not return 200 within 120s"
assert_json "$TMP/health.json" 'd.get("status") == "ok"'

log "Checking container hardening"
for svc in api web; do
  cid="$("${COMPOSE[@]}" ps -q "$svc")"
  [ -n "$cid" ] || die "no container found for service $svc"
  [ "$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$cid")" = "true" ] \
    || die "$svc root filesystem is not read-only"
  docker inspect -f '{{range .HostConfig.SecurityOpt}}{{println .}}{{end}}' "$cid" \
    | grep -q '^no-new-privileges:true$' \
    || die "$svc is missing no-new-privileges"
done
api_cid="$("${COMPOSE[@]}" ps -q api)"
docker inspect -f '{{range .HostConfig.CapDrop}}{{println .}}{{end}}' "$api_cid" \
  | grep -q '^ALL$' || die "api is missing cap_drop: ALL"
api_user="$(docker inspect -f '{{.Config.User}}' "$api_cid")"
case "$api_user" in
  ""|root|0|0:*) die "api container is running as root (USER='$api_user')" ;;
esac

log "Checking UI, SPA fallback, and security headers"
index_status="$(curl -sS -D "$TMP/index.headers" -o "$TMP/index.html" -w '%{http_code}' "$BASE_URL/")"
[ "$index_status" = "200" ] || die "GET / returned $index_status"
grep -q '<div id="root"></div>' "$TMP/index.html" || die "GET / did not return the SPA shell"
grep -qi '^content-type: text/html' "$TMP/index.headers" || die "GET / is not text/html"
grep -qi '^x-content-type-options: nosniff' "$TMP/index.headers" || die "missing nosniff header"
grep -qi '^x-frame-options: DENY' "$TMP/index.headers" || die "missing X-Frame-Options header"
grep -qi '^referrer-policy: no-referrer' "$TMP/index.headers" || die "missing Referrer-Policy header"
grep -qi '^permissions-policy: camera=(), microphone=(), geolocation=()' "$TMP/index.headers" \
  || die "missing Permissions-Policy header"

fallback_status="$(curl -sS -D "$TMP/fallback.headers" -o "$TMP/fallback.html" -w '%{http_code}' "$BASE_URL/keys/smoke-route")"
[ "$fallback_status" = "200" ] || die "SPA fallback returned $fallback_status"
grep -qi '^content-type: text/html' "$TMP/fallback.headers" || die "SPA fallback is not text/html"
cmp -s "$TMP/index.html" "$TMP/fallback.html" || die "SPA fallback did not serve index.html"

log "Checking Host header filtering"
bad_host_status="$(curl -sS -o "$TMP/bad-host.json" -w '%{http_code}' -H 'Host: forbidden.example' "$BASE_URL/health" || true)"
[ "$bad_host_status" = "400" ] || die "expected 400 for a disallowed Host header, got $bad_host_status"

log "Checking Redis operations through the nginx /api proxy"
CONN="{\"host\":\"$REDIS_NAME\",\"port\":6379,\"db\":0,\"ssl\":false}"
SMOKE_KEY="smoke:container:roundtrip"
SMOKE_VALUE="hello from the container smoke test"

post_json /api/connect "$CONN" "$TMP/connect.json"
assert_json "$TMP/connect.json" 'd.get("connected") is True and d.get("serverVersion", "").startswith("7")'

post_json /api/key/string \
  "{\"connection\":$CONN,\"key\":\"$SMOKE_KEY\",\"value\":\"$SMOKE_VALUE\",\"ttlSeconds\":60}" \
  "$TMP/set.json"
assert_json "$TMP/set.json" 'd.get("ok") is True'

post_json /api/key/read "{\"connection\":$CONN,\"key\":\"$SMOKE_KEY\"}" "$TMP/read.json"
assert_json "$TMP/read.json" 'd.get("type") == "string" and d.get("stringValue") == "hello from the container smoke test" and d.get("pttlMs", -1) > 0'

post_json /api/keys/scan \
  "{\"connection\":$CONN,\"pattern\":\"smoke:*\",\"type\":\"string\",\"count\":100}" \
  "$TMP/scan.json"
assert_json "$TMP/scan.json" '[k.get("key") for k in d.get("keys", []) if k.get("key") == "smoke:container:roundtrip"] == ["smoke:container:roundtrip"]'

post_json /api/key/delete \
  "{\"connection\":$CONN,\"key\":\"$SMOKE_KEY\",\"confirm\":\"$SMOKE_KEY\"}" \
  "$TMP/delete.json"
assert_json "$TMP/delete.json" 'd.get("ok") is True'

deleted_status="$(curl -sS -o "$TMP/read-deleted.json" -w '%{http_code}' -X POST \
  "$BASE_URL/api/key/read" -H 'Content-Type: application/json' \
  --data "{\"connection\":$CONN,\"key\":\"$SMOKE_KEY\"}" || true)"
[ "$deleted_status" = "404" ] || die "expected 404 after deleting key, got $deleted_status"

post_json /api/disconnect "$CONN" "$TMP/disconnect.json"
assert_json "$TMP/disconnect.json" 'd.get("ok") is True'

log "All container smoke checks passed."
