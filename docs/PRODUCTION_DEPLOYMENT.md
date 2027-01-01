# Production deployment guide

This guide covers running redis-client-v1 as a shared internal tool. The app is two stateless containers — an nginx container serving the React UI and proxying `/api` to an ASP.NET Core API container — plus whatever Redis servers your team connects to.

## Read this first: security model

redis-client-v1 has **no built-in authentication, authorization, audit trail, or per-user access control**. Anyone who can load the UI can use any Redis server the API container can reach, including creating, renaming, editing, and deleting keys. Treat it as a trusted-network operator tool, not an internet-facing SaaS.

- **Put an authenticating proxy in front of it.** Terminate TLS and require SSO (preferred) or at minimum a strong shared credential at the ingress. Never publish port 8080 or the API directly.
- **The API accepts a Redis host, port, username, and password in every request.** It will try to connect wherever it is told. Restrict container egress to the Redis hosts the team is allowed to use; block link-local metadata endpoints (`169.254.169.254`) and control-plane/internal services. Do not give the API container a cloud instance role.
- **Credentials live in memory and optionally in the browser.** The API caches one Redis connection per server and holds the credentials in process memory until restart or disconnect. The UI stores non-secret connection fields in `localStorage`; the password is only saved there if the user ticks “Remember password on this device.” Avoid that option on shared workstations.
- **Use Redis TLS for anything crossing an untrusted network, and avoid “Allow self-signed.”** That option disables certificate validation.
- **Use a least-privileged Redis ACL user per environment** (for example separate Stage/QA and Production users). Do not hand the app an admin user. Test the ACL with the operations you expect people to use.
- The app can mutate and delete production keys. Ensure the target Redis instances have the backups and change controls appropriate for their environment.

## What gets deployed

| Component | Image | Listens on | Exposure |
| --- | --- | --- | --- |
| `web` | `web/Dockerfile` (Node 22 build → nginx 1.27) | `8080` | Host loopback `127.0.0.1:8080` in the supplied Compose file |
| `api` | `src/RedisClient.Api/Dockerfile` (.NET 10 ASP.NET runtime) | `8080` | Internal Compose network only; no host port |

```
browser
  │ HTTPS + SSO/auth
  ▼
ingress (Caddy / nginx / Traefik / corporate LB)  :443
  │ HTTP to 127.0.0.1:8080
  ▼
web container: nginx — static UI + /api and /health proxy
  │ Docker network
  ▼
api container: ASP.NET Core — Redis multiplexer cache
  │ outbound TCP/TLS
  ▼
Redis targets (Stage/QA, Integration, Production)
```

The browser never talks to Redis directly. The API is stateless: there is no database, volume, or server-side session to back up.

## Option A: Docker Compose on one VM (recommended starting point)

Prerequisites: Docker Engine with Compose v2, a DNS name, a way to terminate TLS, and network access from the VM/container to the Redis servers. You do **not** need .NET or Node installed on the server when using the container build.

1. Clone the repository and configure the host allowlist:

   ```bash
   git clone https://github.com/donagarcia/redis-client-v1.git
   cd redis-client-v1
   cp .env.production.example .env
   # Edit .env: set ALLOWED_HOSTS to the public DNS name, e.g. redis.example.internal
   ```

   `ALLOWED_HOSTS` must match the `Host` header forwarded by your ingress. It accepts a semicolon-separated list (ASP.NET Core format, e.g. `redis.example.internal;redis.internal`). Leaving it as `*` disables host filtering and is only appropriate for a quick trial.

2. Build and start:

   ```bash
   docker compose -f compose.prod.yml up -d --build
   ```

   On first start, the API must pass its health check before nginx starts. The stack makes no outbound connection until a user clicks Connect in the UI.

3. Verify locally on the VM:

   ```bash
   curl -fsS http://127.0.0.1:8080/health        # {"status":"ok"}
   curl -fsSI http://127.0.0.1:8080/ | head      # HTTP/1.1 200 OK
   docker compose -f compose.prod.yml ps
   ```

   `/health` only proves the API process is alive; it does not test Redis connectivity.

4. Put TLS and authentication in front of `127.0.0.1:8080`. The supplied port binding is loopback-only so the only intended path in is through your ingress. If the ingress runs on a different host, bind `web` to a private interface or put both containers on the same private network — do not expose it publicly.

5. Open `https://redis.example.internal`, connect to a non-production Redis, and run a read/search. Then verify your ingress rejects unauthenticated requests.

### TLS + authentication ingress example (Caddy)

Use your normal corporate SSO gateway if you have one. For a small team, Caddy with an identity-aware proxy (`forward_auth` to oauth2-proxy/Authelia) is preferable to a shared password. A minimal basic-auth fallback looks like this on the same VM:

```caddyfile
redis.example.internal {
    tls ops@example.com
    basic_auth {
        ops $2a$14$REPLACE_WITH_OUTPUT_OF_CADDY_HASH_PASSWORD
    }
    reverse_proxy 127.0.0.1:8080
}
```

Generate the hash with `caddy hash-password`. Basic auth is only a minimum; it protects the UI and `/api` equally. Caddy preserves the `Host` header, so keep `ALLOWED_HOSTS` aligned with the DNS name. If your edge proxy has its own request-body limit, raise it to at least the nginx limit (25 MB by default), or large string saves will fail at the edge.

### Day-2 operations

```bash
# Logs (no built-in log retention; configure Docker log rotation or ship stdout)
docker compose -f compose.prod.yml logs -f --tail=100 api web

# Update from source and recreate
git pull
docker compose -f compose.prod.yml up -d --build

# Restart one service (API restart drops cached Redis pools; the next request reconnects)
docker compose -f compose.prod.yml restart api

# Stop without deleting images
docker compose -f compose.prod.yml down
```

There are no volumes or database migrations. Roll back by checking out the previous revision and rebuilding, or by pinning the previous image digest in `.env` and running `docker compose -f compose.prod.yml up -d --no-build`.

## Option B: Build once, publish images

Build on a CI/runner machine, push to a registry, and let servers pull immutable digests:

```bash
docker build -f src/RedisClient.Api/Dockerfile -t ghcr.io/your-org/redis-client-api:1.0.0 .
docker build -t ghcr.io/your-org/redis-client-web:1.0.0 web
docker push ghcr.io/your-org/redis-client-api:1.0.0
docker push ghcr.io/your-org/redis-client-web:1.0.0
```

Resolve the pushed digests with `docker inspect --format '{{index .RepoDigests 0}}' <image>` and put them in `.env`:

```dotenv
API_IMAGE=ghcr.io/your-org/redis-client-api@sha256:...
WEB_IMAGE=ghcr.io/your-org/redis-client-web@sha256:...
```

Then on the server:

```bash
docker compose -f compose.prod.yml pull
docker compose -f compose.prod.yml up -d --no-build
```

The repository's CI builds the API, runs the web unit tests and production build, validates `compose.prod.yml`, builds both production container images with Buildx, and smoke-tests the running stack (with an ephemeral Redis) via `scripts/smoke-containers.sh`; it does not publish or push images yet. Add registry login and a push step to `.github/workflows/ci.yml` if you want automated image publishing.

## Configuration reference

| Setting | Where | Notes |
| --- | --- | --- |
| `ALLOWED_HOSTS` | `.env` → API `AllowedHosts` | Public DNS name(s) forwarded as `Host`, separated by semicolons (e.g. `app.example.com;app.internal`); set this in production. |
| `API_IMAGE`, `WEB_IMAGE` | `.env` | Pin registry digests, or omit to use/build `*-local` images. |
| `ASPNETCORE_ENVIRONMENT` | `compose.prod.yml` | `Production`. |
| `ASPNETCORE_HTTP_PORTS` | `compose.prod.yml` | `8080`, internal container port. |
| `client_max_body_size` | `web/nginx.conf` | Default `25m`. Raise it in nginx and at every front proxy if users save strings larger than that. |
| `proxy_read_timeout` / `proxy_send_timeout` | `web/nginx.conf` | Default `60s`; Redis connect timeouts are already bounded in the API. |

Redis connection settings (host, port, database, username, password, TLS, allow-self-signed, environment label) are entered per user in the UI, not configured on the server. The environment label is only a label in the browser — it does not enforce which Redis server can be reached.

## Hardening checklist

- [ ] Ingress requires SSO or strong authentication; port 8080 and the API port are not reachable from untrusted networks.
- [ ] TLS terminates at the ingress; no plain HTTP URL is handed to users.
- [ ] Egress from the API container is restricted at the host firewall/cloud security group/NetworkPolicy to the intended Redis endpoints (and DNS). Block link-local/metadata ranges.
- [ ] Each environment has a dedicated Redis ACL user with only the needed commands and key patterns; admin commands (`FLUSHALL`, `CONFIG`, `ACL`, `DEBUG`, `REPLICAOF`, `SHUTDOWN`, etc.) are denied.
- [ ] Redis TLS is enabled where traffic crosses a network boundary, and “Allow self-signed” is off in normal use.
- [ ] Containers run with the supplied read-only filesystems and dropped capabilities; API runs as the non-root `app` user.
- [ ] Docker log rotation or centralized log collection is configured, and HTTP request-body logging is not enabled (request bodies contain Redis passwords).
- [ ] Resource limits (CPU/memory) are set for your host; a single user can load large string values or many keys.
- [ ] Redis backup/restore and change-control expectations are understood, because users of this tool can create, rename, edit, and delete keys.

The Compose file enforces the container-level basics: the API has no published port, `cap_drop: ALL`, `no-new-privileges`, a read-only root filesystem, and a tmpfs for `/tmp`; the web container is read-only with tmpfs for nginx runtime files and binds only to `127.0.0.1`. Review and adapt these if your platform has stricter policies.

## Monitoring and health

- **Liveness:** `GET /health` on the API (also proxied by nginx) returns `{"status":"ok"}`. Use it for container/load-balancer health; it is not a Redis connectivity test.
- **Logs:** both containers log to stdout/stderr. Configure the Docker `json-file` driver with `max-size`/`max-file` or ship logs to your platform. API access logs do not include request bodies by default; keep it that way.
- **No built-in metrics, tracing, or audit log:** alert on container restarts, health-check failures, ingress 5xx rates, and Redis-side alerts. An audit trail of who changed which key would need to be added at the API or Redis layer.
- **Scaling:** the app has no server-side sessions, so multiple replicas can sit behind a load balancer. Each API replica keeps its own Redis connection pools and in-memory credential cache, so a browser may reconnect when routed to another replica. No sticky sessions are required.

## Kubernetes notes

There are no Kubernetes manifests in this repository; the Compose file is the tested path. If you port the containers to Kubernetes:

- Expose only the `web` Deployment through an Ingress; keep the `api` Service `ClusterIP` only.
- `web/nginx.conf` uses Docker's embedded DNS (`resolver 127.0.0.11`) and proxies to the Compose service name `api`. Change the resolver to your cluster DNS and point at a Service named `api` in the same namespace, or replace the static nginx proxy with an Ingress that routes `/api` directly to the API Service.
- Keep the read-only root filesystems, tmpfs mounts, non-root API user, and add a `NetworkPolicy` limiting API egress to Redis.
- Terminate TLS and authenticate at the Ingress, and set `ALLOWED_HOSTS` to the Ingress hostname.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| UI loads but API calls return `502` | `docker compose -f compose.prod.yml ps` and `logs api`; confirm the API health check is healthy. The web container re-resolves `api` every 10 seconds after a recreate. |
| `400 Invalid Hostname` / host rejected | Set `ALLOWED_HOSTS` to the exact hostname in the browser URL (no port), then `up -d`. |
| Save fails with `413` | Raise `client_max_body_size` in `web/nginx.conf` **and** the body limit on the front proxy/LB, then rebuild the web image. |
| “Could not connect” to Redis | From the API container, check name resolution and TCP reachability, for example `docker compose -f compose.prod.yml exec api bash -c 'exec 3<>/dev/tcp/redis-host.example/6379 && echo reachable'`. Check the Redis bind address, firewall/NetworkPolicy, ACL username/password, and TLS/CA settings. Do not enable Allow self-signed as a permanent fix. |
| TLS handshake failed | Use a certificate signed by a CA the API container trusts, or install the internal CA in the API image/host; verify the Redis hostname matches the certificate. |
| Browser shows stale UI after deploy | Hard refresh once; HTML is revalidated while hashed `/assets/*` files are cached for a year. |
| Basic-auth prompt loops at ingress | Ensure the ingress forwards `Host` and `X-Forwarded-Proto`, and that health checks target the loopback port directly rather than an authenticated path. |
