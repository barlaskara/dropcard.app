# 03 · Technical Framework & Security Architecture

This framework specifies **how** to implement **Asymmetric Verification**, **2–4 Message Receiver Anonymity**, **48h UX Removal vs. 6-Month Encrypted Compliance Vault**, **Pre-Delivery Moderation**, and **One-Time Policy/Terms Acceptance** without violating any rule in `01-legal-and-governance-framework.md`.

---

## 1. High-Level System Architecture

```
  ┌──────────────────────────────────────────────────────────────────────┐
  │                        CLIENT PWA (dropnote.ch)                      │
  │  • Short Inline Notice + One-Time Policy/Terms Tick + 18+ Exit Guard │
  │  • Strictly Text-Only UI (no photo/video/file picker, no link render)│
  │  • Persistent "Do you need help?" Drawer (Leave/Drop/Report/Call)    │
  │  • Drop & Host Flow (requires Verified Session)                      │
  │  • Scan Flow (anon 2–4 text replies) & Spaces Flow (pre-join consent)│
  └───────────────┬──────────────────────────────────┬───────────────────┘
                  │                                  │
                  ▼                                  ▼
  ┌──────────────────────────────┐   ┌───────────────────────────────────┐
  │  IDENTITY & QUOTA GATEWAY    │   │  SAFETY & MODERATION PIPELINE     │
  │  • +18 Consent Pre-Sign-Up   │   │  • Platform-wide text/plain ONLY  │
  │  • Burner-Email & MX Filter  │   │    (zero photos, videos, or files)│
  │  • Email OTP -> Guided       │   │  • Global URL/link hard blocker   │
  │    Passkey (or Email OTP)    │   │  • Automated toxicity/CSAM check  │
  │  • Receiver Sandbox Token    │   │  • DSA Report + Freeze trigger    │
  └───────────────┬──────────────┘   └─────────────────┬─────────────────┘
                  │                                    │
                  └──────────────────┬─────────────────┘
                                     ▼
  ┌──────────────────────────────────────────────────────────────────────┐
  │                    DUAL-STORAGE DATA ARCHITECTURE                    │
  │                                                                      │
  │  1) ACTIVE OPERATIONAL DB (0–48h UX)                                 │
  │     • qr_codes, chats, messages, consent_receipts                    │
  │     • Strict 48h expiry; hard-purged from active UI & tables at 48h  │
  │                                                                      │
  │  2) ISOLATED COMPLIANCE VAULT (Day 0–Day 180 / 6 Months)             │
  │     • Append-only, KMS envelope-encrypted (AES-256-GCM)              │
  │     • Stores encrypted content + hashed actor ID + event timestamps  │
  │     • ZERO operational read access; admin access requires Report ID  │
  │       or Verified Legal Warrant + dual-approval audit entry          │
  │     • Auto-shredded at Day 180 UNLESS legal_hold = true              │
  └──────────────────────────────────────────────────────────────────────┘
```

---

## 2. Verification & Friction Architecture

### A. Dropper & Host Verification (`18+` Consent Gate → Non-Disposable Email OTP → Guided Passkey)
No phone numbers, SMS OTPs, selfies, or traditional passwords are collected. Authentication runs cleanly across the **PWA** with zero per-user SMS cost:

1. **Step 1 — Pre-Registration `18+` Consent Gate:**
   - Before entering an email address to sign up, the user confirms `18+` age eligibility and accepts the Privacy Policy & Terms (`Consent Gate`)—recording lawful notice prior to collecting any personal email.
2. **Step 2 — Pre-OTP Disposable Email Filter & Anti-Bot Shield (Runs *Before* Any OTP Email Is Sent):**
   - When the user enters an email address, the backend checks:
     - **Disposable Domain Denylist + MX Check:** Rejects temporary/burner mail domains (e.g., `10minutemail`, `tempmail`, `mailinator`, and live `disposable-email-domains` lists) and domains without valid DNS `MX` records.
     - **Canonical Email Normalization:** Strips `+tags` and dot tricks (`j.doe+1@gmail.com` → `jdoe@gmail.com`) before computing `email_hmac = HMAC_SHA256(pepper, normalized_email)` in `verified_subjects`—blocking single-inbox ban evasion while never exposing the email to peers.
     - **Bot & Rate Protection:** Applies Cloudflare Turnstile + IP/device throttling to stop automated sign-ups.
3. **Step 3 — 6-Digit Email OTP Verification:**
   - Sends a short-lived single-use Email OTP (`10 min` TTL, max attempts capped) to issue an authenticated session.
4. **Step 4 — Guided On-Device Passkey (`WebAuthn`) Creation & Email OTP Fallback:**
   - Immediately after first Email OTP sign-up, the PWA guides the user to register an **on-device Passkey** (Face ID / Touch ID / Fingerprint / Windows Hello) for instant passwordless future logins:
     - **Privacy:** Biometrics remain strictly on the user's device hardware; DropNote stores only the WebAuthn `credential_id` and public key.
     - **If User Declines Passkey (or Uses Another Device):** The user must re-verify via **Email OTP sent to the exact same verified email address** on every subsequent login—reinforcing real inbox ownership and discouraging disposable addresses.
   - **Why No Phone Numbers & No Traditional Passwords:** Phone OTP adds carrier/SMS friction and still cannot guarantee true identity or safety; passwords introduce credential-stuffing risk. Non-disposable Email OTP + Passkeys keep onboarding fast, global, and passwordless.
5. **Peer Blindness:**
   - Peers only see a random per-chat/Space `ephemeral_alias` (e.g., *Amber Owl*) and generated abstract symbol.

### B. Receiver Anonymous Sandbox (First 2–4 Messages With Zero Account)
When a stranger scans an active DropCode card (venue `75 × 45 mm` Print Kit card or self-printed B&W PDF card):
1. **One-Time Consent Gate:** If `consent_version` is not yet accepted on this device, show the **Short Notice** + `18+ & Full Terms/Privacy` tick (once per version).
2. **Consent-First Note Preview (Zero Spam):**
   - Receiver reads the single Dropper note (plus optional coarse spot label).
   - Dropper **cannot** send a second message until Receiver actively taps **Reply**.
   - Receiver can tap **Report & Block** immediately without replying.
3. **Issuing the Receiver Sandbox Token:**
   - On first reply, server issues a signed, HTTP-only `receiver_sandbox_token` bound to:
     - `chat_id`
     - `anon_device_token`
     - `ip_prefix_hash` (for anti-flood rate limiting)
     - `reply_quota_max = 3` *(configurable `2–4` messages per Rule L2)*
4. **Deterministic Quota Enforcement (Server-Authoritative):**
   - Server counts persisted replies tied to that sandbox session (`replies_used`).
   - Replies `1..3` succeed seamlessly with zero account/email prompt.
   - Attempting reply `#4` (or clicking **Keep Permanently** / **Drop Your Own Note**) returns `403 STEP_UP_VERIFICATION_REQUIRED`, presenting an inline **15-second Verification Drawer** (`18+` Consent Check → Email OTP → Guided Passkey) that preserves the exact draft message and unlocks full participation immediately.

---

## 3. Dual Retention Architecture: 48h User Removal vs. 6-Month Compliance Vault

### A. Active Operational Lifecycle (`0–48 Hours`)
- Every note and chat carries `expires_at = activated_at + 48h` (unless mutually Kept into a permanent contact chat).
- At `now() >= expires_at`:
  - Client immediately hides the chat ("Expired").
  - Scheduled cleanup job **hard-deletes** expired rows from operational `messages`, `chats`, and `qr_codes` (except permanent Kept contacts).
  - User-facing recovery is impossible after `48h`.

### B. Isolated 6-Month Compliance Vault (`0–180 Days`)
- **Write-Once Capture:** Whenever a note is dropped, a message is sent, or a DSA report is filed, an async server worker writes an encrypted record into a **separate database schema/table (`compliance_vault_events`)**:
  - `event_id` (UUID)
  - `chat_id_hash` / `qr_short_id`
  - `actor_subject_hmac` (Dropper's verified `email_hmac` or Receiver's `anon_device_hmac` + `ip_hmac`)
  - `ciphertext_blob` (envelope-encrypted payload using KMS data key rotated monthly — contains message text, moderation score, timestamps; **excludes raw pinpoint GPS coordinates**)
  - `retention_expires_at = created_at + 180 days`
  - `legal_hold` (`boolean`, default `false`)
  - `hold_reason` (`null | "dsa_report" | "law_enforcement_order"`)
- **Zero Operational Access:** Application routes (`/chats`, `/scan`, `/n/:id`, `/print`) have **zero database privileges** (`GRANT` revoked) to read `compliance_vault_events`.
- **Break-Glass Compliance Access:** Only a dedicated Compliance Tool requiring `(report_id OR warrant_ref) + dual-approver signature` can request KMS decryption, writing an immutable `compliance_access_audit` row.
- **Automated Purge at Day 180:** Nightly cron runs `DELETE FROM compliance_vault_events WHERE retention_expires_at <= now() AND legal_hold = false`.

---

## 4. Pre-Delivery Content & Abuse Safety Pipeline (Platform-Wide)

Every initial note and **every** message across the entire platform (Dropper or Receiver, anonymous or verified, 48h ephemeral or Kept) passes **synchronously before persistence**:
1. **Strict Text-Only Schema (`text/plain` Only — Zero Photo/Video/Media):**
   - API endpoints accept **UTF-8 text strings only** (`application/json` with strict string length bounds, e.g. `1–500` chars).
   - **Zero media infrastructure:** No image/video/audio upload endpoints, no `multipart/form-data` parsers, and no object storage media buckets exist anywhere in the stack.
   - Client renders plain text only (`escapeHtml` / React text nodes — never `<a>` autolinking or `<img>`/`<video>` tags in user messages).
2. **Platform-Wide Zero-Link Hard Blocker:**
   - Rejects **all** URLs and link patterns everywhere on the platform (notes, 48h chats, and Kept chats): `http://`, `https://`, `www.`, TLDs (`.ch`, `.de`, `.com`, `.io`, `t.me`, etc.), IP addresses, markdown `[text](url)` links, shortlinks, and common obfuscated links (`example[.]com`, `example dot ch`).
   - Submissions containing a link are rejected immediately before persistence with a clear inline validation prompt (`"Links are not allowed on DropNote. Keep messages text-only."`).
   - Additionally, inside unverified 2–4 reply windows, common off-platform handle-luring patterns (`@username`, `add me on snap/tg`) are flagged/blocked to prevent premature off-platform migration.
3. **Automated Moderation & Under-18 Self-Disclosure Blocker:**
   - Runs fast deterministic blocklist + AI toxicity/threat/CSAM-risk text classification; blocks high-risk content immediately with a neutral policy rejection message.
   - **Zero-Selfie Age-Cue Enforcement:** Scans all notes, Space captions, and replies for minor age self-disclosures (*"I'm 15/16/17"*, *"in high school"*, *"under 18"*). Detection immediately blocks delivery, locks the chat/Space session, clears local sandbox state, triggers the **Under-18 Immediate Exit** screen, and flags `legal_hold = true` if predatory adult behavior is involved.
4. **Rate Limits & Strike Tracking:**
   - Verified Dropper: max `3` active unaccepted drops / `10` per day; instant cooldown or permanent ban across canonical `email_hmac` + device token if severe violation confirmed.
   - Physical Print Kits (`75 × 45 mm` double-sided cardstock with optional open note area) are issued exclusively to business-verified Hosts (`kyb_status = "verified"`), with zero unowned pre-printed Blank QR pools; regular verified users can download static B&W two-sided PDF templates from `dropnote.ch`. Venue batches carry a `batch_id` so compromised cards can be deactivated in one action.
   - Receiver Sandbox: max `3` anonymous text replies per chat (`2–4` cap—never `7–10`, preventing unverified harassment or offline meetup loops), max `5` unique chats started per day per IP/device hash without verification.

---

## 5. `Consent Gate` Component & Session-Persisted Policy Acceptance

### Component Scope (`<ConsentGate />`)
A reusable **`Consent Gate`** component wraps all entry points that process user input or peer visibility: **Drop**, **First-Scan**, **Joining a `Space` (`/spaces`)**, and **Entering a Digital Event Area (`/join/:poolId`)**. Users cannot enter a Space, appear in a digital event area, or send messages until acceptance is recorded.

### Data Schema (`consent_acceptances`) & Session Persistence
- **Server Receipt:** `id`, `subject_or_anon_token`, `terms_version` (`"2026-11-v1"`), `privacy_version` (`"2026-11-v1"`), `confirmed_18_plus` (`true`), `accepted_at`, `context` (`"drop" | "scan" | "space_join" | "event_entry" | "host_create"`), `space_id` (`nullable`)
- **Session & Client Persistence:** Upon ticking the checkbox, the `Consent Gate` persists `{ version: "2026-11-v1", acceptedAt, confirmed18Plus: true }` in **active session state (`sessionStorage` / app session context)** *and* durable client storage (`localStorage`) + server receipt—ensuring zero repeat prompts across the current session and subsequent Drops, Scans, or Space/Event entries unless `privacy_version` changes or the user triggers Under-18 Exit.

### UX Flow
```
  User opens Drop, Scan, Join Space (/spaces), OR Digital Event Area (/join/:poolId)
        │
        ▼
  <ConsentGate /> checks active session state + local flag (`dropnote.consent_v=2026-11-v1`)
        │
        ├── Missing / outdated version:
        │     • Blocks entry to Space / Digital Event Area / Composer
        │     • Renders Short Inline Notice (18+, Space/event visibility if joining,
        │       text-only/no-links/no-media, 48h UX vs 6m safety vault, Help/Exit)
        │     • Links: "Read Full Privacy Policy & Terms of Use"
        │     • Single Checkbox: [ ] I am 18+ and accept the Privacy Policy & Terms of Use
        │     • Persists consent state in active session + localStorage + server receipt
        │
        └── Already accepted in session / storage:
              • Passes straight through (zero repeat friction!)
              • Space/Event entry shows a 1-line visibility badge ("Joining [Space Name] — members here see your alias & caption until you leave")
              • Subtle footer link ("Privacy & Terms · Help / Report") stays quietly accessible
```

---

## 6. Receiver Confidence, "Do You Need Help?" Drawer & Under-18 Immediate Exit

### A. Pre-Scan & Pre-Reply Confidence Notice
On the landing/scan screen (and subtly in the Drop/Print guidelines), display a calm reassurance block:
- *"No obligation: If you received a card from someone unreliable, someone you don't like, or if you feel unsafe, simply throw the note away. You never have to scan it or reply."*
- *"Under 18? Throw away the DropCode and exit this application immediately."*

### B. Persistent In-Chat **`Help` / `Report` Menu** (`"Do you need help?"`)
Every Note Preview, Active Chat header, and Space view includes a prominent **`Help` / `Report`** menu button (`"Do you need help?"`). Opening the menu displays an explicit **Under-18 Disclaimer Banner** at the top:

> **Under-18 Disclaimer:** *"DropNote is strictly for adults (18+). If you are under 18, leave this chat, throw away the DropCode, and exit this application immediately."*

Below the disclaimer, the menu provides five immediate controls:

1. **`Drop the chat` (`POST /api/chats/:id/drop`):**
   - Permanently terminates and drops the active chat for the user in **1 tap**, revoking the `receiver_sandbox_token` (or participant link) and deleting it from their screen.
2. **`Report user` (`POST /api/reports`):**
   - Immediate DSA Art. 16 reporting (*Threats/Violence*, *Harassment*, *Underage Risk*, *Spam/Scam*, *Other*).
   - Locks the conversation immediately, blocks the reported user, and sets `legal_hold = true` on the 6-month Compliance Vault record.
3. **`Leave` (`Leave Chat` / `Leave Space`):**
   - Allows the user to leave the chat or Space immediately at any time with zero obligation or notice to the peer.
4. **`Under 18 — Exit Immediately`:**
   - Clears active session consent/sandbox state, disconnects any open chat or Space presence, and switches to a locked Under-18 Exit screen.
5. **`Call Help` Options (First-Party Locale-Aware System Buttons Only):**
   - Rendered as native platform-owned dial actions (`tel:`) inside the verified **`Help` / `Report`** menu (never user-submitted chat links), automatically prioritizing the user's region with a full country selector:
     - **Europe / General GSM Fallback:** `112` · Victim Support `116 006` · Child Helpline `116 111`
     - **Germany:** Police `110` · *TelefonSeelsorge* `0800 111 0 111` · *Hilfetelefon* `116 016` · *Nummer gegen Kummer* `116 111`
     - **Switzerland:** Police `117` · *Die Dargebotene Hand* `143` · *Pro Juventute* `147` · *Opferhilfe* (regional cantonal victim helpline)
     - **United States:** Emergency `911` · Suicide & Crisis Lifeline `988` · National Domestic Violence Hotline `1-800-799-7233`
     - **Turkey:** Emergency `112` · Social Support / *Alo 183* `183`
     - **Middle East (e.g., UAE / Saudi Arabia):** UAE Police `999` · Saudi Unified Emergency `911` / Police `999`
     - **Asia-Pacific (Examples):** Singapore `999` · Japan Police `110` / Ambulance `119` · South Korea Police `112` · India Emergency `112`

---

## 7. Dedicated Host Portal (`host.dropnote.ch`) & Digital Spaces Architecture (`/spaces`, `/join/:poolId`, Radar)

### A. Host KYB Gate, Mandatory Status + Adaptive Avatar & Moderated Space Feed
Because **Spaces** and **digital event areas** let members checked into the same venue see each other's presence, share Space-bound updates, and exchange offers, the platform enforces five technical invariants:

1. **Pre-Join `<ConsentGate />` Component (`403 CONSENT_REQUIRED`):**
   - Both `/spaces` and `/join/:poolId` wrap entry in the **`Consent Gate`** component requiring acceptance of the Privacy Policy & Terms (`18+`) *before* calling `POST /api/spaces/:poolId/join` or rendering the user in Radar's live member list.
   - Consent state (`consent_version = "2026-11-v1"`) is **persisted in the session** (plus durable localStorage & server `consent_acceptances` receipt).
2. **Mandatory In-Space Status & Context-Adaptive Avatar (`status_theme`):**
   - Joining a Space requires submitting a **short plain-text status once** (e.g., `"reading book"`, `"by the espresso bar"`).
   - The backend maps that moderated status to an updated **system-generated abstract avatar** (`status_icon`, palette, alias—zero user photos/selfies) so members physically present in the Space have a subtle real-world visual clue who is who.
3. **Dedicated Host Portal (`host.dropnote.ch`) & Business Verification (`business_verified`):**
   - Host Mode moves to its own **dedicated subdomain/area (`host.dropnote.ch`)**.
   - Before activating a commercial Space (`POST /api/host/spaces`), publishing gift cards, or accepting payments, the Host must complete Rule L1 identity verification **and** submit business details (legal venue name, address, tax/trade ID, payout onboarding) to pass **Business Verification (`kyb_status = "verified"`)**, alongside an explicit **`18+` Venue Compliance Confirmation**.
4. **Host-Moderated, Space-Bound Public Post, Like & Comment Feed (`space_posts`, `space_comments`):**
   - Space members can post Space-scoped plain-text updates (e.g., *"Hey, the tiramisu is very nice today"*), like, and comment—passed synchronously through the Section 4 text-only/zero-link pipeline.
   - Hosts control **every post and comment** in `host.dropnote.ch` (`POST /api/host/posts/:id/moderate` to hide/delete/pin posts or comments, pause posting, or remove members), while DSA Art. 16 reports go directly to DropNote's Safety Officer.
5. **Instant Leave & Mutual Contact (`Keep`) Addition:**
   - Every Space & Radar view provides a **1-tap `Leave` Space** button alongside **`Help` / `Report`**. Matched pairs can mutually tap **`Add to Contacts (Keep)`** to continue texting later or coordinate returning together next time.

### B. Venue Commerce Engine (`Counter Pass`, `Gift Cards`, `Split Payment` & Waiter-Free `Treat Escrow`)
1. **Matched-Pair Counter Pass (Zero POS Integration):**
   - `GET /api/spaces/:poolId/perk` stays locked until `chat.message_count >= 2` (sender + receiver exchange), rendering a **60-second live animated voucher** with rotating token.
2. **Generic Member-to-Member Venue Offers, Host Gift Cards & Payment Modes (`space_offers` / `gift_cards`):**
   - **Host Gift Cards & Pair Gift Cards (`host.dropnote.ch`):** Business-verified Hosts create fixed-price offers, single gift cards (e.g., *€4 Gift Card*), or **discounted Pair Gift Cards** (e.g., *"2× Tiramisu + Coffee Pair Card"*).
   - **Initiator Payment & Acceptance Mode (`POST /api/treats/authorize`):** `Member A` chooses **`initiator_pays`** (100% covered by `Member A`) or **`split_payment`** (50/50 or custom split) via Stripe / Apple Pay / Google Pay / TWINT, optionally adding a moderated text note, **and selects beforehand whether `allow_private_accept` is enabled** (`true` = allows `Accept Privately` with no chat; `false` = `Chat-Linked`, clearly informing `Member B` that accepting opens the chat).
   - **Zero-Obligation Recipient Choice:** If `allow_private_accept = false`, `Member B` chooses **`Accept & Reply`** or **`Decline` / `Report`** (if `true`, **`Accept Privately`** is also shown). Declining or expiry immediately auto-voids/refunds holds (`€0` charged).
   - **Host Redemption & Hidden `table_number` Fulfillment:** Accepted Gift Cards / Pair Gift Cards are redeemed directly inside `host.dropnote.ch` (or via a 4-digit animated counter code `#4829`). For sit-down delivery, `Member B`'s optional `table_number` is visible solely to the venue tablet and **never exposed to `Member A`**. Zero peer-to-peer payment URLs are allowed in chat text.
3. **Playful Check-In & Puzzle Card Icebreakers (`checkin_puzzle_cards`):**
   - Verified Hosts can distribute physical or digital **Check-In Puzzle Cards** upon venue/event arrival carrying paired codes (`puzzle_pair_id`).
   - When two attendees match their complementary puzzle cards inside the Space (giving them a playful IRL excuse for on-presence conversation), the backend unlocks a Host-configured discount or **Pair Gift Card** redeemable in `host.dropnote.ch`, with optional mutual `Keep` contact linking afterward.


---

## 8. Global Multi-Region Compliance & Localization Architecture

To operate smoothly across **Europe, Switzerland, the USA, Turkey, the Middle East, and Asia** using one clean codebase:

1. **Global High-Water Mark Default:** All users worldwide inherit **EU/Swiss privacy protections by default** (minimization, zero behavioral ad tracking, zero data selling, 48h active deletion, KMS-encrypted 180-day compliance vault, one-time versioned consent).
2. **Regional Residency & Cross-Border Transfer Metadata:**
   - `consent_acceptances` and `verified_subjects` record `region_code` (derived transiently from request edge header without storing raw IP addresses).
   - Supports **regional database pods** (e.g., primary EU/CH Frankfurt/Zurich cluster, plus optional isolated US/MENA/APAC or Turkish data-localization shards as regional MAU grows) governed by SCCs / statutory transfer clauses.
3. **Global Verification & Anti-Abuse Risk Scoring:**
   - Non-disposable Email OTP + Passkeys (WebAuthn) work uniformly worldwide with zero carrier barriers, backed by global disposable-domain denylists, MX validation, canonical email hashing (`email_hmac`), and Turnstile/device rate limiting.
4. **Multilingual & Regional Safety Pipelines:**
   - Pre-delivery moderation classifiers and blocklists support Latin, Turkish, Arabic, and major Asian scripts, enforcing platform-wide **text-only, zero-link, zero-photo/video** rules and regional public-decency / anti-harassment standards consistently everywhere.
5. **Global Privacy Rights & Takedown Routing:**
   - Single privacy intake (`privacy@dropnote.ch`) routes GDPR, revDSG, CCPA/CPRA, KVKK, MENA PDPL, and APAC PDPA/DPDP deletion & access requests within the shortest applicable statutory SLA (≤ 30 days).
   - Safety intake (`safety@dropnote.ch`) handles DSA Art. 16, US NCMEC (`18 U.S.C. § 2258A`), Turkish Law 5651, and global law-enforcement preservation orders under documented dual-approval verification.
