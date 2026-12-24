# Portable Auth, Passkeys, Email & Realtime Boundary

**Last Updated:** 2026-12-24  
**Scope:** Multi-Plane Better Auth (Consumer / Host Portal / Admin Console), WebAuthn Passkeys, Wi-Fi-Safe Disposable Email Policy, Portable Nodemailer SMTP, Turnstile/hCaptcha (incl. `host.dropnote.ch`), `RealtimeClientPort` Polling, and Zero Supabase SDK Dependencies (Client or Server).

---

## 1. Strict Client-Server-Database Boundary

DropNote routes every browser interaction through Nuxt/Nitro (`database -> server/api/ -> app/`):

- **Zero browser Supabase SDK usage:** Legacy `app/utils/supabase.ts` and `app/utils/previewAuthStorage.ts` are removed. ESLint (`eslint.config.js`) rejects any import matching `@supabase/*` or `~/utils/supabase` across `app/**/*.{ts,vue}`.
- **Storage proxy:** Avatar uploads from `app/adapters/web/avatarStorage.ts` post `FormData` to `POST /api/profile/avatar` instead of calling Supabase Storage from the browser.
- **Anonymous device identity preserved:** WebCrypto `ECDSA P-256` (`mb_device` HttpOnly cookie, up to 5 synced devices within 30 days) remains intact alongside Better Auth (`server/utils/auth.ts`, `server/utils/identity.ts`). `server/middleware/csrf.ts` (via `server/utils/csrf.ts`) enforces same-origin checks for `mb_device` as well as consumer (`better-auth`), host (`dn-host`), and admin console (`dn-console`) session cookies.

---

## 2. Standard PostgreSQL Schema (`Migration 08`)

`db/migrations/20261220000001_01_core_identity_and_auth.sql` (squashed from historical Migration `08`) decouples auth tables from Supabase's proprietary `auth` schema so the database can move to Neon or self-hosted PostgreSQL without schema rewrites:

| Table | Purpose |
| :--- | :--- |
| `public.users` | Core portable user table (`email`, `email_verified`, `email_hmac UNIQUE`, `email_domain`, `region_code`, `role`, `strike_count`, `banned_at`, `ban_reason`). |
| `public.auth_sessions` | Better Auth session storage. |
| `public.auth_accounts` | Better Auth account links. |
| `public.auth_verifications` | Hashed OTP & WebAuthn challenge records. |
| `public.user_passkeys` | WebAuthn public keys, credential IDs, `device_type`, `backed_up`, `counter BIGINT`. |
| `public.banned_email_hashes` | HMAC-SHA256 hashes retaining permanent bans even after account deletion. |

All 11 application foreign keys across 9 tables (`profiles`, `devices`, `qr_codes`, `chats`, `contact_requests`, `spaces`, `pool_checkins`, `offer_redemptions`, `push_subscriptions`) reference `public.users(id)`, with the profile auto-creation trigger moved from `auth.users` onto `public.users` and conditional `auth.users` backfill guarded for vanilla PostgreSQL.

---

## 3. Trusted Email Allowlist, Alias Normalization & Ban Hashing

Defined in `packages/contracts/src/auth/emailPolicy.ts` (`normalizeAndValidateTrustedEmail`, `normalizeAndValidateBusinessEmail`, `isDisposableEmailDomain`) and enforced on both client (`app/pages/auth.vue`) and server (`createDropNoteAuth.ts` + `packages/backend/src/modules/identity/domain/AuthAbusePolicy.ts`):

- **Trusted 41-domain personal allowlist:** Google (`gmail.com`, `googlemail.com`), Apple (`icloud.com`, `me.com`, `mac.com`), Microsoft (`outlook.*`, `hotmail.*`, `live.*`), Proton (`proton.me`, `protonmail.com`, `protonmail.ch`, `pm.me`), DACH/CH providers (`bluewin.ch`, `hispeed.ch`, `sunrise.ch`, `gmx.*`, `web.de`, `t-online.de`, `posteo.*`, `mailbox.org`, `freenet.de`, `telekom.de`), and Yahoo (`yahoo.com`, `yahoo.de`, `yahoo.ch`). Disposable inboxes are matched via exact/subdomain/registrable-label checks (`DISPOSABLE_EMAIL_DOMAINS`, avoiding substring false positives on business domains such as `templebar.ch` or `dropcoffee.ch`), and university/organization domains are guided toward private personal emails.
- **Anti-abuse canonicalization & `DROPNOTE_ADMIN_EMAILS`:** Maps `googlemail.com -> gmail.com`, strips `+alias` subaddressing, strips dots (`.`) in `gmail.com` local-parts, blocks non-ASCII/homograph characters, and re-validates dot placement after `+tag` stripping (rejecting e.g. `user.+tag@outlook.com`). Explicit `DROPNOTE_ADMIN_EMAILS` use `normalizeAndValidateBusinessEmail` so custom operator domains (like `@dropnote.ch`) can sign in via `?admin=1` or `@dropnote.ch` without relaxing the consumer allowlist.
- **Device-scoped disposable abuse blocking (Wi-Fi safe):** A disposable-email attempt hard-blocks only the offending `mb_device` for 24 hours (`AUTH_ACCESS_BLOCKED` / `DISPOSABLE_EMAIL_BLOCKED`), while trusted-proxy IP tracking (`TRUST_PROXY`) increments a 15-minute strike counter and triggers a 15-minute `429` (`AUTH_RATE_LIMITED`) cooldown only after 3+ attempts — preventing café/campus Wi-Fi NAT lockouts. Client lockout in `app/pages/auth.vue` triggers strictly on `AUTH_ACCESS_BLOCKED` / `DISPOSABLE_EMAIL_BLOCKED` (never on generic `403`s).
- **Zero-cleartext ban checks & cleanup:** `computeEmailHmac(canonicalEmail, EMAIL_HMAC_PEPPER)` (`packages/backend/src/modules/identity/domain/EmailHmac.ts`) blocks banned emails in `hooks.before` and `databaseHooks.user.create.before`, and records permanent bans into `banned_email_hashes`. Migration `12` (`20261203000012_12_auth_verifications_purge.sql`) prunes expired `auth_verifications`, `auth_sessions`, and time-bounded `banned_email_hashes` via `public.purge_expired_data()`.

---

## 4. Passwordless Email OTP & On-Device Passkeys

Implemented in `packages/backend/src/modules/identity/infra/createDropNoteAuth.ts` (Better Auth + `emailOTP` + `@better-auth/passkey` + `pg.Pool`) and `app/adapters/web/authClient.ts`:

- **No passwords:** `emailAndPassword.enabled = false`.
- **6-digit hashed OTPs:** `emailOTP({ otpLength: 6, expiresIn: 600, allowedAttempts: 5, storeOTP: "hashed", rateLimit: { window: 60, max: 5 } })`.
- **WebAuthn Passkeys (`rpID` anchored to `dropnote.ch` / `localhost` in dev):** Configured with `residentKey: "required"`, `userVerification: "preferred"`, and `authenticatorAttachment: "platform"`.
  - **iOS / iPadOS:** Stores discoverable keys in **iCloud Keychain** / Apple Passwords (works across Safari, iOS Chrome, and Home Screen PWAs; `multiDevice`, `backed_up: true`).
  - **Android:** Stores discoverable keys in **Google Password Manager** / Android Credential Manager (`multiDevice`, `backed_up: true`), falling back locally only when sync/manager is disabled.
- **Mandatory-with-Escape-Hatch UX & Duplicate Suppression (`app/pages/auth.vue`, `authClient.ts`):** After 6-digit OTP verification, checks whether this device already registered a passkey (`getDevicePasskeyState` + `listPasskeys()`) and suppresses duplicate passkey prompts when already present on the device (avoiding WebAuthn `InvalidStateError` / `"already registered"` errors). Reveals `"Continue with Email OTP instead"` when platform passkeys are unavailable or after a cancellation/failure once.
- **Fast Passkey Sign-In & Staged Progress UI:**
  - Single-query `isUserIdBanned(pool, userId)` in `createDropNoteAuth.ts` and `pg.Pool` `keepAlive: true` (`max: 10`) in `server/utils/db.ts`.
  - `auth.vue` hydrates `setAuthSessionState()` immediately from `signInWithPasskey()` response data (refreshing full session in the background) and awaits only `/api/chats/bind` in `bindCurrentDeviceToAccount({ awaitBackgroundSync: false })` while notification & Radar syncs run asynchronously.
  - `PasskeyLoginStage` (`"preparing" | "biometric" | "verifying" | "syncing"`) drives a live animated progress bar on `/auth`.
  - **Passkeys & Account Recovery** management lives in `app/pages/profile/account.vue` (list/add/remove passkeys while Email OTP stays active for lost-device recovery).

---

## 5. Portable Email (`EmailSenderPort` + Nodemailer), Reminders & Template Overrides

Located in `packages/backend/src/kernel/email/`:

- **`EmailSenderPort`:** Decouples auth, lifecycle, reminder, and manual admin emails from SMTP so swapping providers (Infomaniak → Brevo / Resend / Postmark SMTP relay or HTTP API) requires only env/DNS changes. Every send accepts optional `category` (`"otp" | "welcome" | "passkey" | "account_deleted" | "enforcement" | "unread_reminder" | "admin_manual"`), `headers`, and `skipAuditBcc`, returning `{ messageId?: string }`.
- **`NodemailerEmailAdapter`:** Uses `pool: false` with `5s`/`10s` timeouts for Vercel Serverless safety; `resolveSmtpTlsOptions` enforces STARTTLS (`secure: false, requireTLS: true`) on port `587` and implicit TLS (`secure: true, requireTLS: false`) on port `465`. Supports optional `EMAIL_AUDIT_BCC` for interim mailbox visibility while on plain SMTP — **strictly excluding** `category: "otp"` (and `skipAuditBcc: true`) so live login codes never land in a shared inbox.
- **`ConsoleEmailAdapter`:** Prints formatted OTP codes and emails to the server terminal when `SMTP_HOST` is blank or `EMAIL_PROVIDER=console`.
- **Built-in Templates & Safe DB Overrides (`emailTemplates.ts`, `templateOverrides.ts`, Migration `11`):** Centralized HTML + plain-text templates (`otp_login`, `welcome`, `passkey_changed`, `account_deleted`, `enforcement_notice`, peer-blind `unread_reminder`, plus HTML-escaped `renderAdminNoticeEmail`). Optional structured overrides live in `public.email_templates` (cached 30s in `PostgresEmailTemplatesRepository`, invalidated on save/reset), strictly validating required/allowed/forbidden `{{tokens}}` (e.g., `otp_login` requires `{{code}}`; `unread_reminder` forbids message body/sender tokens) and escaping all text into paragraphs (zero raw HTML). Any DB error or invalid override falls back safely to `emailTemplates.ts`.
- **Peer-Blind Unread Reminders & RFC 8058 Unsubscribe (`Migration 10`):** `public.chats.last_read_{a,b}_at` tracks server-side read cursors (without ever touching `chats.last_activity_at`), `public.users` tracks `email_reminders_enabled`, `last_unread_reminder_at`, and throttled `last_active_at`. `ScheduledJobsService` claims eligible users (default: 20/hr, 7d inactive, 7d cooldown) inside a short `pg_try_advisory_xact_lock` transaction **before** releasing the DB connection and sending SMTP digests with HMAC-signed `List-Unsubscribe` / `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers pointing to `GET`/`POST /api/email/unsubscribe`. Users can also toggle reminders in `/profile/account`.
- **Admin Console On-Demand Email & Jobs (`console.dropnote.ch`):** Operators manage `email_unread_reminders` and `db_purge` schedules/dry-runs (`public.scheduled_job_configs`, triggered hourly by `.github/workflows/scheduled-jobs.yml` calling `POST /api/internal/jobs/tick` with Bearer `CRON_SECRET`), send on-demand templated emails (`POST /api/console/email/send`, logging only `{ templateKey, provider, messageId }` to `admin_audit_logs` — never email bodies), send enforcement notices automatically on manual bans, and edit/preview/reset the 6 managed templates (`POST /api/console/email-templates/{list,update,reset,preview}`) inside a sandboxed `<iframe sandbox="">` preview.

---

## 6. Optional Bot Protection (Turnstile Default)

Controlled by `CAPTCHA_ENABLED` and `CAPTCHA_PROVIDER` via `server/api/auth/config.get.ts` and `app/components/auth/CaptchaWidget.vue`:

- **Cloudflare Turnstile (default):** Lazily injects `challenges.cloudflare.com/turnstile/v0/api.js?render=explicit` only on `/auth` and `/portal/auth` when enabled, binds `action: "email-otp-signin"`, and validates `expectedAction` + `allowedHostnames` server-side in Better Auth's `captcha()` plugin (automatically stripping `localhost`/`127.0.0.1` in production).
  - **Host Portal (`/portal/auth`):** Password registration and OTP flows render `<CaptchaWidget />` and pass `x-captcha-response` through `app/adapters/web/hostAuthClient.ts`. `server/utils/runtime-env.ts` resolves `hostTurnstileAllowedHostnames` (including `host.localhost` / `host.dropnote.test` locally and `host.dropnote.ch` in production, overridable via `TURNSTILE_HOSTNAMES_*`), which must also be listed in your Cloudflare Turnstile widget's Allowed Hostnames.
- **hCaptcha optional fallback:** Zero extra npm packages; `js.hcaptcha.com/1/api.js` is never loaded unless `CAPTCHA_PROVIDER=hcaptcha` is configured.

---

## 7. Portable Realtime Polling & Single-`.env` Runtime Resolution

- **`RealtimeClientPort` (`app/adapters/web/realtimeClient.ts`):** Replaces browser-side `supabase.channel(...)` in `useChatRealtime.ts` and `useNotifications.ts` with visibility- and network-aware adaptive cursor polling against `POST /api/chats/poll` (`2.5s -> 5s -> 8s`, pauses when hidden/offline) paired with existing VAPID Web Push, ready for future swap to Nitro SSE or Centrifugo.
- **`resolveDropNoteRuntimeEnv` (`server/utils/runtime-env.ts`):** Resolves `local` vs `production` settings from a single `.env` (`DROPNOTE_ENV` or `NODE_ENV`), supporting optional `*_LOCAL` / `*_PROD` overrides (`BETTER_AUTH_URL_*`, `WEBAUTHN_RP_ID_*`, `WEBAUTHN_ORIGINS_*`, `HOST_AUTH_URL_*`, `HOST_WEBAUTHN_RP_ID_*`, `CONSOLE_AUTH_URL_*`, `CONSOLE_WEBAUTHN_RP_ID_*`, `TURNSTILE_HOSTNAMES_*`, `EMAIL_PROVIDER_*`, `TRUST_PROXY`) and deriving `useSecureCookies` from `https://`.

---

## 8. 3-Plane Subdomain Auth Split (`Migration 14`)

A single Nuxt 4 / Nitro server hosts three isolated authentication planes with host-only cookies (`shared/plane.ts`, `app/middleware/plane-routing.global.ts`):

| Plane | Hostname (`dev` / `prod`) | Auth Base Path & Cookie Prefix | Tables | Auth Rules |
| :--- | :--- | :--- | :--- | :--- |
| **Consumer** | `localhost:3000` / `dropnote.ch` | `/api/auth` · `better-auth` | `public.users`, `auth_*`, `user_passkeys` | Passwordless Email OTP + Passkey, 41-domain personal allowlist |
| **Host Portal** | `host.localhost:3000` / `host.dropnote.ch` | `/api/host-auth` · `dn-host` | `public.host_users`, `host_*`, `host_passkeys`, `host_organizations` | Email + Password + OTP + Passkey, `normalizeAndValidateBusinessEmail()`, CAPTCHA-protected |
| **Admin Console** | `console.localhost:3000` / `console.dropnote.ch` | `/api/console-auth` · `dn-console` | `public.console_users`, `console_*`, `console_passkeys`, `admin_audit_logs` | Strict `DROPNOTE_ADMIN_EMAILS` allowlist (clear error when unset), passwordless OTP + Passkey only |

### Local Subdomain Testing
- `vite.server.allowedHosts` (`nuxt.config.ts`) permits `.localhost` and `.dropnote.test`, and `server/utils/runtime-env.ts` resolves origin/WebAuthn defaults for `http://localhost:3000`, `http://host.localhost:3000`, and `http://console.localhost:3000` out of the box (Chromium & Safari resolve `*.localhost` to `127.0.0.1` without `/etc/hosts` edits).
- Keep your browser on `localhost` rather than `127.0.0.1` if testing shared cookie behavior on consumer routes, and make sure `DROPNOTE_ADMIN_EMAILS` contains your operator email before signing into `http://console.localhost:3000/console/auth`.
