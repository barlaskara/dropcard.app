# DropNote Scaling & Multi-Node Readiness

**Date:** `2026-12-24`  
**Scope:** PostgreSQL scaling readiness, stateless multi-server Node.js/Nitro support, and remaining operational & high-scale items.

DropNote is **ready to scale horizontally across multiple stateless Node.js/Nitro instances without sticky sessions**, backed by portable PostgreSQL 17+ and S3-compatible object storage. All P0, P1, P2, and previously deferred scaling items are implemented in code; only production rollout of Migration `09` and long-term high-traffic optimizations remain open.

---

## 1. Database State & Scaling Readiness

**Schema & Portability:** PostgreSQL 17+, **9 migrations** (`db/migrations/` `01`–`09`), **42 active tables**, **14 functions**, SHA-256 checksum tracking (`app_migrations.applied_migrations`), zero `@supabase/supabase-js` runtime dependencies, and portable path-style SigV4 object storage (`S3ObjectStorageAdapter`).

### 3-Role Least-Privilege Separation

| Role / Env Var | Connection | Permissions & Timeouts | Purpose |
| :--- | :--- | :--- | :--- |
| **Owner** (`MIGRATION_DATABASE_URL`) | Direct (non-pooler) | Full DDL & migration ownership | CLI/CI schema migrations and backups only. |
| **`dropnote_app`** (`DATABASE_URL`) | Pooled (`-pooler` / PgBouncer) | DML only, no DDL, append-only `admin_audit_logs`, RLS enforced; `15s` statement / `5s` lock / `30s` idle-in-tx; `PG_POOL_MAX` default `10` (clamped `1..50`) | Runtime API and SSR traffic across all Node instances. |
| **`dropnote_maintenance`** (`MAINTENANCE_DATABASE_URL`) | Direct (non-pooler) | **0 table privileges**, `EXECUTE` on `purge_expired_data(INT, INT)` only; `60s` statement / `10s` lock / `60s` idle-in-tx | Nightly external cron (`.github/workflows/db-purge.yml` or `npm run db:purge`). |

### Multi-Node Database Protections

- **Pool resilience & TLS:** `server/utils/db.ts` attaches an idle `pg.Pool` `'error'` listener (prevents crashes on scale-to-zero/PgBouncer resets), respects `sslmode=verify-full`/`verify-ca` TLS verification, and classifies transient outages via `isDatabaseUnavailableError()`.
- **Coordinated retention:** `purge_expired_data()` is guarded by `pg_try_advisory_xact_lock`, supports `DISABLE_IN_REQUEST_CLEANUP=true` when an external cron owns cleanup, and prunes stale `push_subscriptions` older than 90 days.
- **Shared PostgreSQL rate limits:** Atomic `consume_rate_limit_atomic` RPC (`rate_limit_buckets`) and Better Auth `rateLimit.storage: "database"` (`auth_rate_limits`) enforce limits consistently across `N` instances.
- **Write & query efficiency:** Conditional `devices.last_seen_at` throttling (`> 5 minutes`), SQL `geoBounds` bounding-box filtering on Open Space & AirNotes, `messages_touch_updated_at` trigger safety net, and anonymous `abuse_reports` deduplication index.

---

## 2. Application Parts Already Ready for Multi-Server Scaling

| Area | Implementation | Multi-Node Behavior |
| :--- | :--- | :--- |
| **Auth & Identity** (`dropnote.ch`, `host.dropnote.ch`, `console.dropnote.ch`) | Postgres-backed Better Auth sessions + `120s` compact signed `session.cookieCache` on Consumer & Host Portal (disabled on Admin Console; bypassed on `/api/account/delete`); HMAC-SHA256 `mb_device` cookie with unified prod fail-fast secret resolution (`DEVICE_SESSION_SECRET` → `BETTER_AUTH_SECRET` → `AUTH_SECRET`). | Stateless across nodes; transient DB/pool outages return HTTP `503` instead of downgrading auth or triggering device rotation. |
| **Rate Limiting & Proxy/CSRF Safety** | Shared Postgres `await enforceRateLimit(...)` across all API handlers, DB-backed Better Auth rate limits, and `TRUST_PROXY`-gated IP resolution (`resolveClientIpFromHeaders`) and CSRF forwarded-header checks. | Consistent global limits across `N` servers; spoofed `X-Forwarded-For` blocked when `TRUST_PROXY` is unset. |
| **Non-Blocking Node.js Event Loop** | DropCode matching offloaded to esbuild-bundled `node:worker_threads` pool (`WorkerPoolDoodleMatcher` via `npm run build:worker`) + `5s` single-flight active doodle cache with mutation invalidation; fire-and-forget `void` Web Push in `ChatService.send()`; bounded LRU+TTL+single-flight `OsmGeocoderAdapter` cache (`15m` search / `60m` reverse / `60s` negative) with compliant `User-Agent`. | Heavy vision matching and slow push/geocoder relays no longer stall unrelated API/SSR requests on Node's main thread. |
| **Object Storage & Avatars** | `S3ObjectStorageAdapter` with streaming `getObjectStream()` GET proxy + `If-None-Match` `304`, upload magic-byte verification (`detectImageMimeFromBytes`), and safe superseded-key pruning (`deletePrefix(..., { excludeKey })`) on `ProfileService.update()`. | Zero local disk state; minimal per-request heap buffering and no orphaned avatar blobs on replacement. |
| **SSR, Caching & Client Offloading** | Multi-plane-safe Nitro `swr` (`maxAge: 300`, `staleMaxAge: 86_400`, `varies: ["host", "x-forwarded-host"]`) on data-free consumer SSR shells (`nuxt.config.ts`); adaptive chat/inbox polling with `±15%` jitter; SSR-safe `useState` in `useAppUpdate.ts`; `/scan` offloads QR (`BarcodeDetector` → `app/workers/qr.worker.ts` `jsQR`) and OpenCV (`vision.worker.ts`) off the browser main thread. | Safe multi-host shell caching without cross-plane leaks, reduced thundering-herd polling, and smooth mobile scanning. |
| **Health & Runtime Hygiene** | Liveness (`GET /api/health`) and DB readiness (`GET /api/health/ready`); VAPID keys required from env in production; zero local filesystem state. | Load balancers can safely add/remove nodes and stop routing on DB loss. |

---

## 3. Multi-Node Reference Architecture

```text
                        ┌────────────────────────────────────┐
                        │     CDN / Edge WAF / Rate Limit    │
                        │  (Caches /_nuxt/** & s-maxage HTML)│
                        └─────────────────┬──────────────────┘
                                          │
                        ┌─────────────────▼──────────────────┐
                        │  Stateless L7 LB (No Sticky Req'd) │
                        └───────┬──────────────────┬─────────┘
                                │                  │
                ┌───────────────▼──┐            ┌──▼───────────────┐
                │  Nitro Node #1   │   . . .    │  Nitro Node #N   │
                │   + Nitro SWR    │            │   + Nitro SWR    │
                │ + worker_threads │            │ + worker_threads │
                │  (vision match)  │            │  (vision match)  │
                └───────┬──┬───────┘            └──┬──┬────────────┘
                        │  │                       │  │
           ┌────────────┘  │                       │  └──────────────┐
           ▼               ▼                       ▼                 ▼
┌──────────────────────┐ ┌──────────────────┐ ┌────────────────────────────────┐
│ PgBouncer (-pooler)  │ │ S3 Object Store  │ │ Nightly External Cron (psql)   │
│  dropnote_app role   │ │(Streaming avatars│ │ dropnote_maintenance (0 tables)│
└──────────┬───────────┘ │ + 304 / cleanup) │ │ .github/workflows/db-purge.yml │
           │             └──────────────────┘ └───────────────┬────────────────┘
           ▼                                                  │
┌──────────────────────────────────────────────────────────────▼─┐
│ PostgreSQL 17+ (42 tables, 14 functions, RLS on, 9 migrations) │
│ dropnote_app: 15s/5s/30s · dropnote_maintenance: 60s/10s/60s   │
│ advisory-locked purge_expired_data() · atomic rate limits      │
└────────────────────────────────────────────────────────────────┘
```

---

## 4. What Still Remains Open

### Production Rollout / Ops Checklist (Before Multi-Node Cutover)

1. Provision the `dropnote_maintenance` role on the production database (see [`DATABASE_MIGRATION_GUIDE.md`](./DATABASE_MIGRATION_GUIDE.md)).
2. Run `npm run db:migrate && npm run db:check` to apply Migration `09` and verify all 3 roles (`42` tables, `14` functions).
3. Add `MAINTENANCE_DATABASE_URL` to GitHub Secrets, confirm `.github/workflows/db-purge.yml` succeeds, and set `DISABLE_IN_REQUEST_CLEANUP=true` in the production app environment.
4. Verify identical shared secrets and sizing across every server: `BETTER_AUTH_SECRET`, `DEVICE_SESSION_SECRET`, `EMAIL_HMAC_PEPPER`, `VAPID_*`, `TRUST_PROXY=true`, and `PG_POOL_MAX` budgeted safely below PgBouncer limits (`N × PG_POOL_MAX`). See [`ENVIRONMENT_VARIABLES.md`](./ENVIRONMENT_VARIABLES.md).

### Future High-Scale Backlog (Defer Until Traffic Warrants)

1. **Durable background job queue for Push & SMTP:** Chat push delivery is fire-and-forget in-process (no durable retry if a process restarts mid-send), and `NodemailerEmailAdapter` still opens unpooled SMTP connections (`pool: false`) inside OTP/auth request handlers.
2. **Shared cross-node cache & geocoder:** `NoteService`'s `5s` doodle cache, `OsmGeocoderAdapter`'s LRU/TTL cache, and Nitro's default in-memory `swr` storage are per-instance; swap to Redis/shared Nitro storage and a commercial or self-hosted geocoder at higher traffic.
3. **Push-based realtime transport:** Wire the `server/utils/realtime.ts` `RealtimePort` seam to Redis Pub/Sub or PostgreSQL `LISTEN/NOTIFY` + Nitro SSE/WebSockets when concurrent chat volume outgrows adaptive polling.
4. **Large-table DB & Node threadpool tuning:** Add PostGIS `GIST` indexes for `air_notes`/`space_posts` (past tens of thousands of active rows), consider monthly partitioning for `messages`/`admin_audit_logs` (multi-million rows), bound concurrency / review the query plan on `findCandidateChatsForActor()`, and tune `UV_THREADPOOL_SIZE=8..16` under heavy concurrent `scrypt`/crypto load.
