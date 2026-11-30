# DropNote Platform Legal & Regulatory Governance Framework

**Service:** DropNote (`dropnote.ch`)  
**Document Version:** `2026-11-v1`  
**Regulatory Strategy:** European Union, Germany & Switzerland as the **Global High-Water Mark Baseline**, layered for worldwide deployment across the **United States, Turkey, the Middle East, and Asia-Pacific**.

> **Counsel Review Notice:** This framework translates statutory obligations into mandatory product, privacy, and engineering invariants. Before public launch in any jurisdiction, qualified local legal counsel must review and finalize entity registration details, statutory representatives (e.g., GDPR Art. 27 EU Rep, German *Impressum*, local filings where volume thresholds apply), and the written **Legitimate Interest Assessment (LIA)** and **Data Protection Impact Assessment (DPIA)**.

---

## 1. Strategic Foundation: The Global "High-Water Mark" Model

DropNote connects **mini-tarot (`75 × 45 mm`, front & back printed) venue DropCards**, optional user-printed static B&W card templates (`DropCode`), and venue-based digital pools (`host.dropnote.ch` & `Spaces`) to strictly text-based digital conversations (with zero unowned pre-printed Blank QR pools). Because DropNote targets **Europe and Switzerland** alongside **North America (USA), Turkey, the Middle East, and Asia-Pacific**, the platform adopts **EU, German, and Swiss law** as its baseline architecture:

- **Why Europe & Switzerland First:** GDPR, the EU Digital Services Act (DSA), ePrivacy, German youth/media statutes (DDG, JMStV, JuSchG, StGB), and the Swiss revised Federal Act on Data Protection (revDSG/FADP) impose the strictest global thresholds for data minimization, layered consent, purpose isolation, content accountability, and retention limits.
- **Global Leverage:** Designing engineering and data flows to satisfy this **High-Water Mark** means DropNote avoids risky dark patterns, unauthorized data monetization, or unmoderated anonymous sprawl across all global markets, while cleanly layering jurisdiction-specific duties (such as US CCPA/NCMEC, Turkish KVKK/Law 5651, GCC PDPL/cybercrime, and APAC DPDP/PDPA/APPI).

### Applicable Regulatory Matrix

| Jurisdiction / Market | Governing Frameworks | Key Compliance Obligations for DropNote |
| :--- | :--- | :--- |
| **European Union (Global Baseline)** | **GDPR** (Reg. 2016/679), **DSA** (Reg. 2022/2065), **ePrivacy Directive** | Upfront layered Art. 13 notice; strict legal bases (Art. 6); storage limitation (Art. 5(1)(e)); Art. 35 DPIA; Art. 27 EU Representative (if established outside EEA); 1-tap Notice-and-Action reporting (DSA Art. 16); Statements of Reasons & appeals (Art. 17, 20); repeat-offender suspension (Art. 23). |
| **Germany** | **DDG**, **BDSG**, **JuSchG / JMStV**, **StGB** | Statutory *Impressum*; Bundesnetzagentur DSA oversight; `18+` adult-only boundary and strict prohibition on minor-targeted spaces/distribution; rapid takedown and preservation for criminal threats, stalking, hate speech, or exploitation (StGB §§ 126, 176ff, 184b, 241). |
| **Switzerland** | **revDSG / FADP**, **StGB**, **BÜPF** (where applicable) | Privacy by Design and Default (Art. 7); transparent upfront notice (Art. 19); proportionate justification (Art. 31); criminal-law compliance (StGB Art. 197 youth/CSAM, threats/extortion); lawful evidence preservation upon valid judicial/police order. |
| **United States** | **CCPA / CPRA** & State Privacy Acts, **COPPA**, **Section 230**, **18 U.S.C. § 2258A (NCMEC)** | Clear Notice at Collection; strict **"No Sale / No Cross-Context Behavioral Ad Sharing"** posture; consumer access/deletion/correction rights; strict `<13` COPPA prohibition (enforced via global `18+` gate); mandatory **NCMEC CyberTipline** reporting if CSAM is detected. |
| **Turkey** | **KVKK (Law No. 6698)**, **Law No. 5651** | *Aydınlatma Metni* notice prior to processing; KVKK Art. 9 cross-border transfer safeguards (SCCs/undertakings); Art. 11 data-subject rights; prompt Law 5651 illegal-content removal and statutory compliance at scale. |
| **Middle East (GCC / MENA)** | **UAE PDPL (45/2021)**, **Saudi PDPL (M/19)**, Local Cybercrime & Public Decency Laws | Explicit upfront consent and lawful basis; cross-border transfer controls; breach notification; strict anti-defamation, anti-harassment, and public-decency controls (structurally de-risked by DropNote's text-only, zero-media design). |
| **Asia-Pacific** | **Singapore PDPA**, **Japan APPI**, **South Korea PIPA**, **India DPDP Act (2023)** | Clear notice and verifiable consent; `18+` adult boundary aligning with India DPDP minor-consent restrictions; designated Data Protection / Grievance Officer (`privacy@dropnote.ch`); timely redressal and transfer safeguards. |

---

## 2. Core Non-Negotiable Governance Rules

### Rule G1 · Peer Pseudonymity ≠ Platform Unaccountability
Strangers interacting via a card or Space never see each other's real identity—only a randomly assigned ephemeral alias and system-generated abstract symbol. However, **initiators and hosts remain accountable to the platform**:
1. **PWA `18+` Consent Gate + Non-Disposable Email OTP (Zero Phone Numbers / Zero Selfies):** Every **Dropper** (note creator) and **Space Host** must first pass the **`18+` Consent Gate** and verify a **non-disposable email address via Email OTP** *before* creating a DropCode or hosting a Space. Pre-printed unowned Blank QR card pools are prohibited; physical Print Kits (`75 × 45 mm`) are issued strictly to business-verified venues, while regular verified users may download static B&W double-sided PDF templates. Phone numbers, facial scans, and ID selfies are **not** collected.
2. **Pre-OTP Temporary/Burner Email Filtering:** Disposable/temp-mail domains (`10minutemail`, `tempmail`, `mailinator`, etc.) and domains lacking valid DNS `MX` records are blocked *before* any OTP email is sent, alongside Cloudflare Turnstile / rate limiting.
3. **Guided On-Device Passkey (`WebAuthn`) & Same-Email OTP Fallback:** Immediately after initial Email OTP verification on the PWA, users are guided to create an **on-device Passkey** (biometrics remain strictly on-device; DropNote stores only the public key). If the user declines Passkey creation or switches devices, every subsequent login requires **re-verifying via Email OTP to the exact same verified email address**. Traditional passwords are prohibited.
4. **Cryptographic Isolation:** Canonicalized email addresses (`+tags`/Gmail dot tricks stripped) are converted to keyed `HMAC-SHA256` hashes (`email_hmac`) for anti-ban and rate-limit enforcement and are never exposed on peer-facing APIs.

### Rule G2 · Asymmetric Receiver Sandbox (2–4 Anonymous Replies)
To preserve physical pickup usability while containing abuse risk:
- A **Receiver** scanning an active DropCode may read the initial approved note and send **up to 2–4 plain-text replies** (`reply_quota_max = 3` default—never `7–10`, because allowing 7–10 unverified turns lets a bad actor finish an entire harassment, scam, or offline meetup coordination loop without verified accountability) without creating an account, **strictly conditioned on**:
  1. Completion of the **one-time `18+` + Privacy Policy & Terms tick** (`Privacy-Policy-Short.md`).
  2. Strict enforcement of the **Text-Only, Zero-Link, Zero-Handle** sandbox.
  3. Synchronous **pre-delivery automated safety filtering** before message persistence.
  4. **Consent-first preview:** A Dropper cannot send follow-up messages until the Receiver actively replies.
  5. Mandatory step-up verification (`18+` Consent + Email OTP / Passkey) before reply `#4` (or `#5`), tapping *Keep Permanently*, dropping a new note, or hosting a Space.

### Rule G3 · Platform-Wide Text-Only, Zero-Link & Zero-Media Invariant
To eliminate the primary vectors of CSAM imagery, non-consensual intimate media (NCII), malware distribution, phishing redirects, and regional public-decency violations:
1. **Strictly Text-Based Only:** DropNote accepts and renders plain UTF-8 text (`text/plain`) across **100% of the platform** (DropCode notes, 48-hour chats, Kept chats, Space names/blurbs, and member captions).
2. **Zero Photo, Video, Audio, or File Sharing:** Image uploads, video sharing, voice clips, GIFs, stickers, and file attachments are disabled everywhere—both before and after verification or *Keep*. No media upload endpoints or user media storage buckets exist.
3. **Zero Links Anywhere:** Clickable or unclickable URLs, shortlinks, domains, IP links, and obfuscated URLs are technically blocked in all user-submitted text across the entire platform.

### Rule G4 · Strict `18+` Age Boundary & Immediate Under-18 Exit
1. DropNote operates strictly as an **18+ adults-only platform** worldwide. Even though the platform is 100% text-only, four statutory and safety barriers prevent allowing users under 18:
   - **Physical Proximity + Anonymous Contact Risk:** Cards and venue Spaces prove real-world proximity; mixing adults and minors creates acute grooming, stalking, and offline meetup liability under German (*StGB*), Swiss (*StGB*), and US criminal laws.
   - **Verifiable Parental Consent Statutes:** **GDPR Art. 8** (under 16 in Germany), **US COPPA** (<13), and **India DPDP Act (2023)** (<18) forbid processing email addresses, Passkey credentials, device tokens, and 6-month compliance logs from minors without verifiable parental consent.
   - **EU DSA Art. 28 & German *JMStV / JuSchG*:** Minors-accessible services face strict youth-design bans on default stranger discovery and unmoderated proximity contact.
   - **App Store Classification:** Apple App Store and Google Play classify Tinder-like proximity check-in Spaces and drink-gifting flows as **17+/18+**.
2. First-time consent requires explicit `18+` confirmation (`confirmed_18_plus = true`).
3. **Automated Under-18 Self-Disclosure Blocker (Zero Selfies Required):** Pre-delivery filters scan notes, Space captions, and replies for minor age self-disclosures (*"I'm 16"*, *"17yo"*, *"high school"*, *"under 18"*); matches immediately auto-lock the thread, revoke Space/session presence, trigger the **Under-18 Immediate Exit** screen, and set `legal_hold = true` if predatory adult behavior is involved.
4. Pre-entry notices, Terms, and the in-chat/Space **"Do you need help?"** menu explicitly state: *"If you are under 18, throw away the DropCode, leave the Space or chat, and exit this application immediately."*
5. Print Kit guidance and Host rules strictly prohibit placing cards or QR posters in schools, youth centers, or children/teen sections of libraries or public venues.

### Rule G5 · Dual Data Retention (`48h` User Removal vs. `6-Month` Isolated Compliance Vault)
Keeping all user messages in ordinary product storage for 6 months without separation, justification, or upfront notice violates **GDPR Art. 5(1)(e)** and German constitutional data-retention safeguards. DropNote reconciles ephemeral UX with safety/legal compliance via strict architectural separation:
1. **Active Operational Database (`0–48 Hours`):** Stores user-facing notes and ephemeral chats. At **48 hours** (unless mutually *Kept*), messages are **permanently deleted** from operational tables and user screens with zero user recovery.
2. **Isolated Compliance Vault (`Day 0–Day 180 / 6 Months`):** Separate, append-only database schema encrypted via KMS envelope encryption (`AES-256-GCM`), storing encrypted plain-text safety logs, hashed actor IDs, moderation flags, and timestamps strictly for:
   - Investigating delayed abuse, harassment, or DSA reports;
   - Enforcing repeat-offender bans across canonical `email_hmac` / device tokens;
   - Responding to binding judicial, police, or statutory preservation orders.
3. **Lawful Basis & Transparency:** Grounded in **GDPR Art. 6(1)(f)** (documented LIA for platform safety & anti-abuse) and **Art. 6(1)(c)** (legal obligations), **Swiss revDSG Art. 31**, and disclosed plainly in `Privacy-Policy-Short.md` and `Privacy-Policy-Long.md`.
4. **Zero Standing Operational Access:** Product/engineering UIs have zero read privileges (`GRANT` revoked). Decryption requires a logged `Report ID` or `Legal Order Reference` plus dual-approver authorization.
5. **Hard Auto-Purge at Day 180:** Automated daily purge permanently deletes all Vault records at **180 days**, except rows marked `legal_hold = true` for an active investigation or valid official preservation order.
6. **Coarse Location Minimization:** Optional proximity locks (`>= 300 m`) are disabled by default, never exposed to peers, purged at `48 hours`, and excluded from standard 6-month text archives unless attached to a specific safety report.

### Rule G6 · Dedicated Host Portal (`host.dropnote.ch`) & Digital Spaces (Events, Parties, Festivals, Cafés, Bars & 18+ Library Sections)
When venues or organizers host a **Digital Space** or **digital event area** (`/spaces`, `/join/:poolId`) via **`host.dropnote.ch`**:
1. **Pre-Join `Consent Gate` Component (Session-Persisted):** No user may enter a Space or digital event area, or become visible to other members, without first accepting the Privacy Policy & Terms (`18+`) via the **`Consent Gate` component**. Once accepted, the consent state is **persisted in the active session** (plus durable client storage and server receipt) so returning or switching Spaces does not re-prompt unless policy terms change.
2. **Mandatory In-Space Status, Adaptive Abstract Avatar & Clear Visibility Disclosure:** Before joining, the UI informs the user which Space they are entering and requires setting a short plain-text **in-Space status once** (e.g., *"reading book"*). DropNote updates their **system-generated abstract avatar** based on that status (zero uploaded photos) so fellow members inside the Space have an intuitive IRL clue until they tap **Leave**.
3. **Dedicated Host Portal (`host.dropnote.ch`) & Business Verification (KYB):** Host Mode operates in a separate portal (`host.dropnote.ch`). Before activating commercial Spaces, publishing Gift Cards, or redeeming payments, Hosts must pass personal verification (`Rule G1`), submit business details (legal venue name, physical address, tax/trade ID, payout onboarding) for **Business Verification (KYB)**, confirm venue authorization, and enforce `18+` boundaries (for **libraries**, Spaces are permitted **strictly inside adult 18+ digital space sections**, never in minor/teen areas).
4. **Host-Moderated, Space-Bound Public Feed & Dual Moderation:** Space members may publish strictly text-only, Space-bound public posts, likes, and comments (zero links, zero media). Verified Hosts exercise **full moderation control over every post and comment** in their Space (approve/hide/delete posts or comments, pause posting, remove members), while DropNote retains platform authority and direct DSA Art. 16 reporting.
5. **Venue Offers, Gift Cards, Playful Check-In Cards, Split Payments, Mutual Contacts (`Keep`) & Treat Escrow:** Menu treats, fixed-price Gift Cards (e.g., €4 credit), discounted **Pair Gift Cards**—whether **`Initiator Pays`** or **`Split Payment`**—café-sponsored dual-use discount DropCards, and Host-distributed **playful Check-In / Puzzle Cards** unlocking matched discounts/gift cards must operate strictly inside first-party DropNote checkout and Host redemption screens (zero PayPal/Venmo/TWINT links in chat text). The initiator specifies beforehand whether private/no-chat acceptance is allowed or whether accepting opens a chat; regardless, recipients retain **zero obligation to participate, reply, or meet** (`Decline` auto-voids holds), any recipient `table_number` remains **100% hidden from the initiator**, and matched pairs may mutually add each other to persistent DropNote Contacts (`Keep`) strictly by bilateral consent.

### Rule G7 · Receiver Confidence, Chat `Help` / `Report` Menu & Notice-and-Action
1. **Zero Obligation Reassurance:** Every pre-scan screen and Print Kit guideline tells recipients: if you receive a card from someone unreliable, someone you dislike, or feel uncomfortable or threatened, **throw the note away—you have no obligation to scan or reply**.
2. **Persistent Chat Interface `Help` / `Report` Menu (`"Do you need help?"`):** Every note preview, chat interface, and Space view includes a **`Help` / `Report`** menu displaying a **prominent Under-18 Exit Disclaimer** (*"DropNote is strictly 18+. If you are under 18, leave this chat, discard the DropCode, and exit this application immediately"*) alongside four instant controls:
   - **`Drop the chat`** — permanently ends and removes the chat immediately;
   - **`Report user`** — 1-tap DSA Art. 16 report & block (locks the conversation and sets `legal_hold = true`);
   - **`Leave`** — exits the chat or Space immediately with zero obligation (plus dedicated **Under-18 Immediate Exit** clearing session state);
   - **`Call Help` Options** — first-party, region-aware `tel:` emergency & crisis helplines (EU `112` / `116 006` / `116 111`, DE `110` / `0800 111 0 111` / `116 016`, CH `117` / `143` / `147`, US `911` / `988` / `1-800-799-7233`, TR `112` / `183`, UAE/KSA `999` / `911`, SG `999`, JP `110` / `119`, IN `112`).

---

## 3. Pre-Launch Compliance Operational Checklist

- [ ] **Corporate & Statutory Contacts:** Register operating entity, complete German/Swiss *Impressum*, appoint **EU Art. 27 Representative** (if outside EEA), publish `privacy@dropnote.ch` (Data Protection / Grievance Officer) and `safety@dropnote.ch` (DSA Single Point of Contact).
- [ ] **Formal Privacy Documentation:** Sign off written **LIA** and **GDPR Art. 35 DPIA** covering the 6-month Compliance Vault, `email_hmac` hashing, and Space presence.
- [ ] **Transfer Safeguards:** Execute DPAs and EU Standard Contractual Clauses (SCCs) / Swiss & KVKK transfer addenda with cloud database, transactional Email OTP, and moderation providers.
- [ ] **Audit Break-Glass Controls:** Verify DB `GRANT` isolation on `compliance_vault_events`, dual-approval decryption logging, and automated Day-180 TTL shredding job.
- [ ] **Versioned Consent Gate:** Deploy `consent_version = "2026-11-v1"` gate across Drop, First-Scan, Join Space, and Host Create flows.
