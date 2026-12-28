# DropNote Environment Variables & Multi-Server Guide

**Date:** `2026-12-24`  
**Template:** [`.env.example`](../.env.example)

## Overview & Multi-Server Golden Rule

You do **not** generate separate secrets or keys per server. Whether you run **1 server, 10 VPS nodes, or auto-scaled Vercel serverless instances**, all app servers share **one identical production environment set**.

- **Vercel:** Set environment variables once in **Project Settings → Environment Variables** (`Production` / `Preview`). Vercel automatically injects the same set into every scaled-out serverless instance.
- **Multi-VPS / Docker / Kubernetes:** Store one canonical production env set in a secrets manager (e.g., Doppler, Infisical, Vault, 1Password Secrets, or Kubernetes/Docker Secrets) and sync it to every node.
- **Only machine-sizing / bind variables** (`PG_POOL_MAX`, optional `UV_THREADPOOL_SIZE`, optional `PORT`/`HOST`) ever vary per node.
- **Never put privileged DB URLs on app servers:** `MIGRATION_DATABASE_URL` and `MAINTENANCE_DATABASE_URL` belong strictly in local CLI, migration CI, or nightly cron secrets.

---

## Quick Secret Generation Commands

Run each command separately so every secret is unique:

```bash
# 1. Auth session secret, device cookie secret, and email HMAC pepper (run 3 times)
openssl rand -hex 32

# 2. Web Push VAPID P-256 keypair (run ONCE for all production servers)
npx web-push generate-vapid-keys
```

> `VAPID_PUBLIC_KEY` can technically be derived from `VAPID_PRIVATE_KEY` at runtime (`server/utils/push.ts`), though setting both explicitly is recommended so mismatched deployments fail fast on boot.

---

## Reference Tables

### A. Database & Scaling

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `DATABASE_URL` | **Same on all servers** | Yes | Pooled (`-pooler` / PgBouncer) connection URI for the least-privilege `dropnote_app` role from Neon, Supabase Postgres, RDS, or self-hosted Postgres. |
| `MIGRATION_DATABASE_URL` | **CLI / Migration CI only** *(never on app servers)* | CLI only | Direct (non-pooler) connection URI for the DB owner role used by `npm run db:migrate`. |
| `MAINTENANCE_DATABASE_URL` | **Cron / CLI only** *(never on app servers)* | Cron only | Direct (non-pooler) connection URI for the zero-table-grant `dropnote_maintenance` role (store in GitHub Actions secret for `.github/workflows/db-purge.yml`). |
| `PG_POOL_MAX` | **Can vary per server** | Optional (default `10`, clamped `1..50`) | Max PostgreSQL pool connections per Node worker. Budget so `N_servers × PG_POOL_MAX` stays safely below your PgBouncer/DB pool limit (e.g., `5` across 10 servers). |
| `CRON_SECRET` | **Must be identical** *(and in GitHub Actions secret)* | Required for scheduled jobs ticker | `openssl rand -hex 32`. Bearer token authenticating `POST /api/internal/jobs/tick` (called hourly by `.github/workflows/scheduled-jobs.yml`). |
| `DISABLE_IN_REQUEST_CLEANUP` | Same on all servers | Recommended (`true`) | Set `true` once an external nightly cron owns `purge_expired_data()` so runtime requests stop triggering cleanup. |
| `UV_THREADPOOL_SIZE` | **Can vary per server** *(Node.js runtime var)* | Optional (default `4`) | Set to `8`–`16` on multi-vCPU VPS nodes to improve throughput for concurrent `scrypt` (Host Portal passwords), crypto, and DNS lookups. |

### B. Cryptographic Secrets (Auth, Device Cookie & Anti-Abuse)

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `BETTER_AUTH_SECRET` *(fallback: `AUTH_SECRET`)* | **Must be identical** | Yes | `openssl rand -hex 32`. Signs Better Auth sessions and `120s` `session.cookieCache` across all 3 planes. Different values across nodes cause random logouts and rejected caches. |
| `DEVICE_SESSION_SECRET` | **Must be identical** | Recommended *(falls back to SHA-256 subkey of `BETTER_AUTH_SECRET`)* | `openssl rand -hex 32`. Signs the HMAC-SHA256 `mb_device` cookie (`server/utils/device-session.ts`). Different values cause servers to reject sibling nodes' device cookies. |
| `EMAIL_HMAC_PEPPER` | **Must be identical & stable** | Recommended *(falls back to SHA-256 subkey of `BETTER_AUTH_SECRET`)* | `openssl rand -hex 32`. Peppers hashed email addresses used for abuse/cooldown checks. Changing it breaks lookups against historical hashes. |

### C. Web Push Notifications (VAPID)

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY` | **Must be identical** | Yes *(`VAPID_PRIVATE_KEY` mandatory; prod fails fast if missing)* | `npx web-push generate-vapid-keys`. Browser push subscriptions bind cryptographically to the public key; mismatched keys across servers trigger `VapidPkHashMismatch` and delete valid subscriptions. |
| `VAPID_SUBJECT` | **Must be identical** | Yes | Non-localhost `mailto:` or `https://` contact URI sent in the VAPID JWT to push services (APNs/FCM/Mozilla), e.g., `mailto:info@dropnote.ch`. |

### D. Email Delivery (SMTP)

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `EMAIL_PROVIDER` | Same on all servers | Optional | Leave blank to auto-use SMTP whenever `SMTP_HOST` is set. Set `console` (or `EMAIL_PROVIDER_LOCAL=console`) locally to log OTPs instead of sending real mail. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Same on all servers | Yes *(for real OTP delivery)* | Credentials from your SMTP provider (e.g., Infomaniak: port `465` with `SMTP_SECURE=true`, or port `587` with `SMTP_SECURE=false`). |
| `EMAIL_FROM`, `EMAIL_REPLY_TO` | Same on all servers | Yes | Sender and reply-to addresses, e.g., `"DropNote <info@dropnote.ch>"` and `info@dropnote.ch`. |
| `EMAIL_AUDIT_BCC` | Same on all servers | Optional *(interim SMTP only)* | Optional BCC mailbox for non-OTP operational emails while on plain SMTP. **Never** BCCs `category: "otp"` login codes. Unset when switching `SMTP_HOST` to Brevo/Resend/Postmark. |

> **Email signing note:** Cryptographic signing for email deliverability (**DKIM, SPF, DMARC**) is configured once at your SMTP provider and DNS records — **not** via per-server keys inside DropNote.

### E. S3-Compatible Object Storage (Avatars)

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `ENDPOINT_URL_S3`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`, `S3_BUCKET`, `S3_FORCE_PATH_STYLE` | Same on all servers | Yes *(for avatar uploads)* | Created in Cloudflare R2, Neon Object Storage, Infomaniak S3, AWS S3, or MinIO. |

### F. Domains, Multi-Plane Auth, Proxy & Admin Access

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `TRUST_PROXY` | Same (`true`) behind LB/Vercel/reverse proxy; `false` only if directly internet-facing | Optional *(defaults `true` in prod, `false` locally)* | Gates trust for `X-Forwarded-For` / `CF-Connecting-IP` rate-limit IPs and CSRF forwarded headers. |
| `DROPNOTE_ENV` | Same (`production` or unset; `local` only for local `npm run preview`) | Optional | Explicit override for local vs. production mode detection when `NODE_ENV` does not match the intended target. |
| `DROPNOTE_ADMIN_EMAILS` | Same on all servers | Required for Admin Console | Comma-separated operator emails permitted to sign into `console.dropnote.ch` (`http://console.localhost:3000` in dev). |
| `BETTER_AUTH_URL*`, `WEBAUTHN_RP_ID*`, `WEBAUTHN_ORIGINS*`, `HOST_AUTH_URL*`, `HOST_WEBAUTHN_RP_ID*`, `CONSOLE_AUTH_URL*`, `CONSOLE_WEBAUTHN_RP_ID*` | Same on all servers | Optional | Automatically default to `dropnote.ch`, `host.dropnote.ch`, and `console.dropnote.ch` in production (and `*.localhost:3000` locally). Supports `_LOCAL` / `_PROD` suffixes. |

### G. Bot Protection (CAPTCHA)

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `CAPTCHA_ENABLED`, `CAPTCHA_PROVIDER` | Same on all servers | Optional | `true`/`false` and `turnstile` (default) or `hcaptcha`. |
| `TURNSTILE_SECRET_KEY`, `NUXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_HOSTNAMES_LOCAL`/`_PROD` | Same on all servers | If Turnstile enabled | From Cloudflare Turnstile dashboard. Add `dropnote.ch`, `www.dropnote.ch`, and `host.dropnote.ch` to Allowed Hostnames. |
| `HCAPTCHA_SECRET_KEY`, `NUXT_PUBLIC_HCAPTCHA_SITE_KEY` | Same on all servers | If hCaptcha enabled | From hCaptcha dashboard. |

### H. Map Tiles, Feature Gates & Retention

| Variable | Multi-Server Rule | Prod Required | How to Get / Generate & Notes |
| :--- | :--- | :---: | :--- |
| `NUXT_PUBLIC_MAP_PROVIDER`, `NUXT_PUBLIC_MAP_API_KEY`, `NUXT_PUBLIC_MAP_TILE_URL`, `NUXT_PUBLIC_MAP_ATTRIBUTION` | Same on all servers | Optional *(defaults to keyless `osm`)* | API key from CARTO, MapTiler, Stadia Maps, Mapbox, or Geoapify. Restrict by HTTP Referer (`dropnote.ch`, `*.dropnote.ch`). |
| `RADAR_SPACES_ENABLED`, `RADAR_SPACES_ALLOWLIST_EMAILS` | Same on all servers | Optional *(default `false`)* | Consumer Radar & Spaces release gate and comma-separated allowlist emails (supports `_LOCAL` / `_PROD` overrides). |
| `HOST_MODE_ENABLED`, `HOST_MODE_ALLOWLIST_EMAILS` | Same on all servers | Optional *(default `false`)* | Consumer Host Mode gate (Host Mode button on Spaces tab, `/host`, `/spaces/create`, and consumer space-hosting APIs) and comma-separated allowlist emails (supports `_LOCAL` / `_PROD` overrides). Requires Radar & Spaces to be enabled for the user; B2B Host Portal (`host.dropnote.ch`) is unaffected. |
| `CHAT_PENDING_NOTE_ARCHIVE_DAYS`, `CHAT_PENDING_NOTE_DELETE_DAYS`, `CHAT_ANON_INACTIVITY_DELETE_DAYS` | Same on all servers | Optional *(defaults `7`, `30`, `30`)* | Positive integer retention timers (days). Registered users' joined chats & contacts are never auto-archived or auto-deleted. |

---

## Running Multiple Domains or Subdomains Against One Database

When two origins share the same PostgreSQL database (for example during a domain migration or alias), keep **database, crypto, and VAPID secrets identical** and only update domain-bound settings:

| Area / Env Vars | Subdomain *(e.g. `app.dropnote.ch`)* | Different Domain *(e.g. `otherdomain.com`)* | Risk If Misconfigured |
| :--- | :--- | :--- | :--- |
| **Database, S3 & Cleanup** (`DATABASE_URL`, `S3_*`, `DISABLE_IN_REQUEST_CLEANUP`) | **Keep identical** | **Keep identical** | Split data, missing avatars, or competing retention cleanups. |
| **Crypto Secrets** (`EMAIL_HMAC_PEPPER`, `BETTER_AUTH_SECRET`, `DEVICE_SESSION_SECRET`) | **Keep identical** | **Keep identical** | Different `EMAIL_HMAC_PEPPER` breaks `users.email_hmac` / `banned_email_hashes` lookups in the shared DB, letting banned emails bypass checks. |
| **Web Push / VAPID** (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) | **Keep identical** (`VAPID_SUBJECT` does not need to match the page domain) | **Keep identical** (`VAPID_SUBJECT` does not need to match the page domain) | `push_subscriptions` is shared; mismatched keys cause `VapidPkHashMismatch`, and `server/utils/push.ts` deletes the other domain's valid subscriptions as stale. |
| **Auth URLs & Origins** (`BETTER_AUTH_URL`, `WEBAUTHN_ORIGINS`, `HOST_AUTH_URL`, `CONSOLE_AUTH_URL`) | Update to `https://app.dropnote.ch` (or include it in `WEBAUTHN_ORIGINS`). | Update all to `https://otherdomain.com` (plus `host.*` / `console.*` if used). | `server/utils/runtime-env.ts` defaults to `https://dropnote.ch`, causing Better Auth `trustedOrigins` / CSRF `403` errors and wrong `appUrl` links. |
| **Passkeys** (`WEBAUTHN_RP_ID`) | Keep `dropnote.ch` and add `https://app.dropnote.ch` to `WEBAUTHN_ORIGINS` — existing passkeys keep working. | Change to `otherdomain.com`. Existing `dropnote.ch` passkeys will **not** work cross-domain (users sign in via OTP and register a new passkey). | Browser throws WebAuthn `SecurityError` on passkey login or registration. |
| **Cloudflare Turnstile / hCaptcha** (`TURNSTILE_HOSTNAMES_PROD`, widget dashboard) | Add the subdomain in the widget dashboard (unless covered by apex `dropnote.ch`) and in `TURNSTILE_HOSTNAMES_PROD` (or leave unset to auto-derive from `BETTER_AUTH_URL`). | Add `otherdomain.com` (and `host.otherdomain.com`) in **both** the widget dashboard and `TURNSTILE_HOSTNAMES_PROD` (or leave unset to auto-derive). | Login/OTP fails server-side CAPTCHA verification with a hostname mismatch even when the widget renders. |
| **Email / SMTP** (`SMTP_*`, `EMAIL_FROM`, `EMAIL_REPLY_TO`) | **No change needed** if keeping `EMAIL_FROM="DropNote <info@dropnote.ch>"`. | **No change needed** if keeping `info@dropnote.ch`; if switching `EMAIL_FROM` to `@otherdomain.com`, authorize that domain and SPF/DKIM/DMARC at the SMTP provider first. | SMTP rejects the `FROM` address or OTP emails land in spam. |
| **Map Tiles** (`NUXT_PUBLIC_MAP_API_KEY`) | Ensure the provider's HTTP Referer allowlist includes `*.dropnote.ch` (not only `dropnote.ch`). | Add `otherdomain.com` / `*.otherdomain.com` to the HTTP Referer allowlist. | Leaflet map tiles return `403 Forbidden`. |
| **Cookies & Sessions** | Host-only cookies — users sign in separately on `app.dropnote.ch` vs. `dropnote.ch` (same DB account, separate browser cookie). | Host-only cookies — separate browser session per domain, same DB user and chats. | Expected browser behavior; nothing breaks. |

> **Safety note:** Only share one database across domains when **every** domain serves production users. Never point a staging or preview subdomain (such as `staging.dropnote.ch`) at the production database.

---

## Secret Rotation Impact

| Secret | Effect of Rotating | Rollout Note |
| :--- | :--- | :--- |
| `BETTER_AUTH_SECRET` | Logs out active Better Auth sessions. If `DEVICE_SESSION_SECRET` / `EMAIL_HMAC_PEPPER` are unset, their derived subkeys also rotate. | Set `DEVICE_SESSION_SECRET` and `EMAIL_HMAC_PEPPER` explicitly so rotating `BETTER_AUTH_SECRET` stays isolated. |
| `DEVICE_SESSION_SECRET` | Invalidates existing `mb_device` cookies; browsers re-register devices. | Roll out to all nodes simultaneously. |
| `EMAIL_HMAC_PEPPER` | Breaks matching against previously stored email hashes (abuse/cooldown history). | Avoid rotating unless compromised. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Invalidates existing browser push subscriptions until users re-subscribe. | Rotate only if compromised; update all nodes in lockstep. |
| `DATABASE_URL`, `SMTP_PASS`, `S3_SECRET_ACCESS_KEY` | Old credentials stop authenticating once revoked. | Use dual-credential overlap on DB/S3 when possible for zero-downtime rotation. |
