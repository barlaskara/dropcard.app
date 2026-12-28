---
description: Core architecture, package boundaries, security, database, scaling, and verification guardrails for DropNote (dropnote.ch).
---

# DropNote (`dropnote.ch`) — Agent Rules

DropNote is a privacy-first IRL icebreaker & ephemeral chat PWA built with **Nuxt 4 + Vue 3 + Tailwind CSS v4 + Nitro + PostgreSQL 17+ (`pg.Pool`) + S3-compatible object storage**. It follows a **Layered Vertical Split** npm workspaces monorepo (`packages/*`) paired with thin Nuxt (`app/`) and Nitro (`server/`) adapters.

---

## Documentation Index (Read Before Touching Each Area)

| Doc | When to Read |
| :--- | :--- |
| [`docs/SKILL.md`](docs/SKILL.md) | Detailed vertical-slice runbook, Spaces 2.0, AirNotes, Print Kit, vision constants, open roadmap |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Full workspace architecture and completed milestone history |
| [`docs/RADAR_AND_SPACES.md`](docs/RADAR_AND_SPACES.md) | Radar & Spaces user-side behavior, DB tables, atomic Waves, check-in geo, rate limits, purge rules |
| [`docs/DATABASE_MIGRATION_GUIDE.md`](docs/DATABASE_MIGRATION_GUIDE.md) | 3-role DB setup, migration authoring, backups/restores, `db:check` / `db:purge` |
| [`docs/SCALING_AND_RUNTIME_REVIEW.md`](docs/SCALING_AND_RUNTIME_REVIEW.md) | Multi-node readiness, event-loop protections, remaining high-scale items |
| [`docs/ENVIRONMENT_VARIABLES.md`](docs/ENVIRONMENT_VARIABLES.md) | Env vars, multi-server vs. multi-domain rules, secret generation & rotation |
| [`docs/PORTABLE_AUTH_AND_EMAIL.md`](docs/PORTABLE_AUTH_AND_EMAIL.md) | 3-plane Better Auth, Passkeys, Nodemailer SMTP, CAPTCHA, anti-abuse policy |
| [`docs/PWA_AND_NOTIFICATIONS_SKILL.md`](docs/PWA_AND_NOTIFICATIONS_SKILL.md) | VAPID Web Push, `sw-push.js` `v7`, IndexedDB chat cache, offline caching |

---

## Workspace Package Boundaries (`eslint.config.js`)

| Package | Role | Must NEVER Import |
| :--- | :--- | :--- |
| **`@dropnote/contracts`** | Pure Zod schemas, DTOs, `emailPolicy`, `textPolicy`, retention config, OpenAPI 3.1 generator | `vue`, `nuxt`, `h3`, `@supabase/*`, `@dropnote/ui`, `@dropnote/backend`, `@dropnote/app-core`, `~/`, `~~/` |
| **`@dropnote/app-core`** | Platform-agnostic typed `createApiClient`, storage ports, IndexedDB chat cache store | `vue`, `nuxt`, `nuxt/*`, `#imports`, `#app`, `h3`, `@dropnote/ui`, `@dropnote/backend`, `~/`, `~~/` |
| **`@dropnote/backend`** | 13 vertical slices, `composition/`, `kernel/` (email, storage, presence) | `h3`, `nitropack`, `nitropack/*`, `nuxt`, `nuxt/*`, `#imports`, `vue`, `@dropnote/ui`, `~/` |
| **`@dropnote/ui`** | Pure Vue 3 primitives/widgets + subpaths `@dropnote/ui/tokens`, `@dropnote/ui/avatar` | `nuxt`, `nuxt/*`, `#imports`, `#app`, `h3`, `@supabase/*`, `vue-sonner`, `@dropnote/backend`, `@dropnote/app-core`, `~/`, `~~/` |
| **`@dropnote/vision-core`** | Pure OpenCV marker detection, normalization, matching, geo checks | `vue`, `nuxt`, `nuxt/*`, `#imports`, `h3`, `@supabase/*`, `@dropnote/vision-web`, `@dropnote/ui`, `@dropnote/backend`, `~/`, `~~/` |
| **`@dropnote/vision-web`** | Browser `jsqr` decoding, image normalization, chime feedback | `nuxt`, `nuxt/*`, `#imports`, `h3`, `@supabase/*`, `@dropnote/backend`, `~/`, `~~/` |

### Non-Negotiable Architecture Rules

- **Nitro subpath imports for `@dropnote/ui`:** Files reachable by Nitro/SSR (`shared/`, `server/`, `nuxt.config.ts`) must import `@dropnote/ui/tokens` or `@dropnote/ui/avatar` — **never** bare `@dropnote/ui`. Keep `packages/ui/src/` free of `import.meta.client` (use `typeof window !== "undefined"`).
- **API client boundary in `app/`:** Pages and composables must call `useApiClient()` (`app/adapters/web/apiClient.ts`) or plane auth clients (`authClient.ts`, `hostAuthClient.ts`, `consoleAuthClient.ts`). Direct `apiGet`/`apiPost` calls live strictly in `app/utils/api.ts` and `app/adapters/web/apiClient.ts`.
- **Zero Supabase & zero mock DB fallbacks:** Never import `@supabase/*` anywhere in the repo. Do not reintroduce in-memory mock DBs; inject fakes via `packages/backend` repository interfaces in Vitest.
- **Presence isolation:** Access `devices.label` inside `packages/backend` exclusively through `PresenceRepository`.
- **Unified client location:** All location-aware flows must use `useUserLocation()`, `app/features/location/geo.ts`, and `LocationContextBar.vue` (no ad-hoc per-page `navigator.geolocation` state).
- **Leaflet invariants:** Wrap map containers in `isolate z-0`, keep maps in default light mode via `app/features/map/tileConfig.ts`, and **never** bind reactive `:class` on `mapContainerRef` (it wipes Leaflet's runtime `.leaflet-container` classes).
- **Standalone package TS:** Keep all 6 workspace `tsconfig.json` files passing independently (`strict: true`, `noEmit: true`).

---

## Security, Domain & Multi-Node Runtime Guardrails

- **3-plane isolation & CSRF:** Respect `dropnote.ch`, `host.dropnote.ch` (`/portal`), and `console.dropnote.ch` (`/console`) routing (`shared/plane.ts`), keep same-origin CSRF checks active (`server/middleware/csrf.ts`), gate `X-Forwarded-*` IP/host trust behind `TRUST_PROXY`, and use shared Postgres `await enforceRateLimit(...)` on API routes.
- **Strict identity & transient DB errors:** Reject mismatched owned `mb_device` cookies with HTTP `409`. Rethrow transient DB/pool/timeout errors as HTTP `503` — **never** silently downgrade auth to `null` or trigger client device rotation. Keep Better Auth `session.cookieCache` **off** on Admin Console and bypass it (`{ disableCookieCache: true }`) on destructive actions like `/api/account/delete`.
- **Domain invariants:** Enforce `validateTextNoLinks` across user text, Dropper auth (`actor.userId`) on note/AirNote creation, the `4`-reply anonymous receiver quota, centralized retention timers in `@dropnote/contracts`, and explicit `edited_at` timestamps for user edits (never repurpose trigger-bumped `updated_at`). For Print Kit, render hand-drawn DropCodes only and write *"18 years old or above"* (never `18+` / `+18`).
- **Non-blocking Node.js & stateless scaling:** Keep DropCode matching in `WorkerPoolDoodleMatcher` (re-run `npm run build:worker` whenever `@dropnote/vision-core` changes), stream S3 avatar GETs (`getObjectStream()`) with `If-None-Match` `304`, validate uploaded image magic bytes, never block HTTP responses on slow push/external I/O, keep Nitro `swr` rules varied by `["host", "x-forwarded-host"]` (never cache auth/portal/console/API routes), and avoid process-local mutable state that breaks horizontal scaling.

---

## Database & Migration Guardrails (`db/migrations/`)

- **Immutable applied migrations:** Never edit already-applied migrations (`01`–`18`, SHA-256 checked in `app_migrations.applied_migrations`). Always add a new numbered migration (`19+`).
- **RLS by default on every new table:** In the same migration file that creates a table, enable RLS, `REVOKE ALL FROM PUBLIC`, grant minimal DML, and add scoped `TO dropnote_app` policies. Put `-- no-transaction` in the first 5 non-empty lines when using `CREATE INDEX CONCURRENTLY`.
- **3-role least privilege:**
  - **Owner** (`MIGRATION_DATABASE_URL`, direct non-pooler): CLI/CI migrations only.
  - **`dropnote_app`** (`DATABASE_URL`, pooled): runtime DML only; no DDL, no `neon_superuser`, no `rolbypassrls`.
  - **`dropnote_maintenance`** (`MAINTENANCE_DATABASE_URL`, direct non-pooler): cron/CLI only; zero table grants, `EXECUTE` on `purge_expired_data(INT, INT)` only.
  - **Never** set `MIGRATION_DATABASE_URL` or `MAINTENANCE_DATABASE_URL` in production app runtime env.

---

## Verification Checklist

Run the relevant checks after changes:

```sh
npm run build:worker      # Required when @dropnote/vision-core changes
npm run openapi:generate  # Required when @dropnote/contracts or server/api routes change
npm run verify:packages   # Standalone tsc / vue-tsc across all 6 workspaces
npm run test              # Vitest suite
npm run typecheck         # Full Nuxt/app vue-tsc --noEmit
npm run lint              # ESLint across app, server, shared, packages
npm run build             # build:worker + production Nuxt/Nitro build
npm run db:migrate && npm run db:check  # When adding/updating migrations
```

**Boundary sanity greps (must stay clean):**
- `grep -rn "getSupabaseClient\|@supabase/" app/` → **0** matches
- `grep -rn "@supabase/supabase-js" package.json server/ packages/` → **0** matches
- `grep -rn "apiPost\|apiGet" app/` → **only** `app/utils/api.ts` and `app/adapters/web/apiClient.ts`
- `grep -rn "import.meta.client" packages/ui/src/` → **0** matches
- `grep -rn "mock-db\|memoryStore" app/ server/ shared/ packages/` → **0** matches
