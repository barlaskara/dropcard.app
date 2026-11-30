# DropNote — Global Privacy Policy

**Effective Date:** `[EFFECTIVE DATE]`  
**Policy Version:** `2026-11-v1`  
**Service / Domain:** DropNote (`dropnote.ch`)

> **Counsel Review Notice:** Replace all `[BRACKETED PLACEHOLDERS]` with finalized corporate entity, registered address, statutory representatives, and regulatory registration details prior to production deployment.

---

## 1. Data Controller & Statutory Contacts

DropNote (`dropnote.ch`) is operated by:  
**`[LEGAL ENTITY NAME]`**  
`[REGISTERED STREET ADDRESS, POSTAL CODE, CITY, COUNTRY]`  
Registration / Company ID: `[COMPANY REGISTRATION NUMBER]`

- **Data Protection Officer / Global Privacy & Grievance Contact:** **`privacy@dropnote.ch`**
- **Trust, Safety & DSA Illegal-Content Single Point of Contact:** **`safety@dropnote.ch`**
- **EU Representative (GDPR Art. 27, if controller is established solely outside the EEA):** **`[EU REPRESENTATIVE NAME & ADDRESS]`**
- **Regional Local Representatives (where statutory thresholds apply, e.g., Turkey):** **`[LOCAL REPRESENTATIVE PLACEHOLDER IF APPLICABLE]`**

---

## 2. Core Privacy Principles

DropNote is built to the **EU GDPR, German DDG/BDSG, and Swiss revDSG** standard globally:
1. **Peer Pseudonymity:** Strangers never see your real name or email address—only a generated alias and abstract system symbol.
2. **No Selfies & No Traditional Passwords:** We do not collect facial scans, government ID photos, or reusable password secrets.
3. **Strictly Text-Based:** We do not process, store, or transmit user photos, videos, audio files, or clickable URLs anywhere on the platform.
4. **Zero Behavioral Ad Profiling & Zero Data Selling:** We **never** sell personal data, share private notes/chats with advertisers, or track you across third-party apps or websites.

---

## 3. Categories of Data Processed, Purposes & Legal Bases

| Processing Context | Personal / Technical Data Processed | Purpose | Legal Basis (GDPR / revDSG / Global) |
| :--- | :--- | :--- | :--- |
| **One-Time Age & Policy Consent** | `consent_version` (`2026-11-v1`), `confirmed_18_plus` flag, context (`drop` / `scan` / `space_join` / `host_create`), timestamp, anonymous device token, `region_code` | Record lawful `18+` confirmation and Privacy/Terms acceptance without re-prompting on future drops, scans, or Space joins | GDPR Art. 6(1)(c) & (f); revDSG Art. 31; verifiable consent under global laws |
| **Dropper & Host Verification (Email OTP + Passkey)** | Non-disposable email address (checked against burner/temp-mail domains and DNS MX records; stored as canonical cryptographic `email_hmac`), verification timestamps, and optional on-device Passkey public key (`WebAuthn`—biometrics remain strictly on-device) | Prevent automated spam, bots, disposable-account sign-ups, fake venue pools, QR tampering, and repeat-offender abuse without collecting phone numbers, selfies, or passwords | GDPR Art. 6(1)(b) (service delivery) & Art. 6(1)(f) (platform security & anti-abuse); revDSG Art. 31 |
| **Digital Spaces, Status & Moderated Feed (`Spaces`)** | Checked-in `space_id`, generated alias, mandatory plain-text in-Space status (which drives your status-adapted abstract avatar—zero user photos), Space-bound public posts, likes & comments, check-in timestamp | Display your anonymous live presence/clue and Space-bound posts inside the selected venue Space until you leave, subject to Host moderation | GDPR Art. 6(1)(b) & explicit pre-join consent gate; revDSG Art. 31 |
| **Host Portal Business Verification (`host.dropnote.ch`)** | Legal business/venue name, address, tax/registration ID, authorized representative email, payout/Stripe Connect details | Verify business identity and venue authorization before activating commercial Spaces, moderating feeds, or redeeming Gift Cards / Pair Vouchers | GDPR Art. 6(1)(b) & (c); revDSG Art. 31 |
| **Receiver Anonymous Sandbox (First 2–4 Replies)** | Signed short-lived sandbox token, anonymous device token, hashed IP prefix, plain-text replies | Let recipients reply 2–4 times without creating an account while enforcing reply limits and anti-flood protection | GDPR Art. 6(1)(b) & (f); revDSG Art. 31 |
| **Active 48h Notes, Chats & Mutual Contacts (`Keep`)** | Short plain-text note, plain-text replies (zero photos, videos, files, or links), ephemeral alias, bilateral *Keep* contact links, optional coarse area lock (`>= 300 m`, never shown to peer) | Deliver ephemeral 48-hour text conversations (or persistent text conversations when both matched participants mutually choose *Keep* / Contacts) | GDPR Art. 6(1)(b); revDSG Art. 31 |
| **Venue Offers, Gift Cards, Split Payments & Treat Escrow** | `space_offers` / `treat_orders` / `gift_cards` item selection, payment mode (`initiator_pays` or `split_payment`), payment authorization status via Stripe / Apple Pay / Google Pay / TWINT (handled solely by PCI-compliant processors), optional hidden `table_number` (routed exclusively to the venue fulfillment tablet) | Issue matched-pair Counter Passes, Host Gift Cards / Pair Gift Cards, or waiter-free bar/table treats anonymously with automatic refund if declined or unclaimed | GDPR Art. 6(1)(b) (transaction & fulfillment) & Art. 6(1)(c) (accounting); revDSG Art. 31 |
| **Automated Safety Moderation** | Real-time automated toxicity, CSAM-risk phrase, URL/link blocking, minor self-disclosure age-cue checks, and handle-luring text checks | Block links, phishing, threats, harassment, underage self-disclosure/access, and minor-exploitation attempts *before* message delivery | GDPR Art. 6(1)(f) (preventing illegal/harmful abuse & enforcing `18+` boundary); revDSG Art. 31 |
| **Isolated 6-Month Compliance Vault** | KMS-encrypted copy of plain-text notes/replies/Space reports, hashed actor identifiers (`email_hmac` or `anon_device_hmac` + `ip_hmac`), moderation flags, timestamps | Investigate delayed abuse reports, enforce permanent repeat-offender bans, and comply with valid judicial, police, or statutory preservation orders | GDPR Art. 6(1)(c) (legal obligation) & Art. 6(1)(f) (documented Legitimate Interest Assessment); revDSG Art. 31 |

---

## 4. Storage, Separation & Retention Periods

1. **User-Facing Active Retention (`48 Hours`):**
   - Unkept DropCode notes and 48-hour ephemeral chats expire automatically **48 hours** after activation and are permanently deleted from active operational tables and user interfaces. Neither participant can recover expired 48-hour chats.
   - Live Space presence ends immediately when you tap **Leave Space** (or switch Spaces).
2. **Mutually Kept Text Chats:**
   - Kept text chats remain active until either participant deletes or closes the conversation (subject to standard account termination rules).
3. **Isolated 6-Month Compliance Vault (`180 Days`):**
   - Logically separated from all user-facing systems, DropNote retains an **envelope-encrypted (`AES-256-GCM`), access-restricted compliance record for 6 months (180 days)** strictly for abuse investigation, repeat-offender ban enforcement, and compliance with valid legal orders.
   - Operational and product staff have **no standing access** to read this vault. Decryption requires an internal safety ticket or verified official order plus dual-person compliance audit logging.
   - An automated daily purge permanently deletes all Vault records at **Day 180**, **unless** an individual record is placed under an active **`legal_hold`** due to a reported incident or binding authority preservation order.
4. **Coarse Location Lock Data:**
   - Proximity locks are optional, coerced to a coarse minimum radius (`>= 300 m`), never revealed to other users, and automatically deleted when the 48-hour note expires.
5. **Waiter-Free Venue Table Fulfillment Data:**
   - When a recipient accepts a sit-down treat and enters a `table_number`, that number is visible strictly to the venue's bar/kitchen tablet for delivery, never shared with the sender, and purged from active order views promptly after fulfillment or expiry (while statutory payment/tax accounting records are retained solely as required by law).

---

## 5. Subprocessors & International Cross-Border Transfers

We engage vetted infrastructure subprocessors (cloud hosting/databases, transactional Email OTP delivery, bot protection, and automated text-safety filtering) bound by written Data Processing Agreements (DPAs).

Where data is processed or transferred across borders (such as between Switzerland, the EEA, the United States, Turkey, the Middle East, or Asia-Pacific), DropNote relies on recognized transfer safeguards, including:
- **European Union Standard Contractual Clauses (SCCs)** and adequacy decisions;
- **Swiss FDPIC-approved transfer safeguards**;
- **Turkish KVKK Article 9** standard contracts / statutory transfer mechanisms;
- Contractual and technical safeguards (encryption in transit and at rest, strict key isolation) required under applicable GCC and Asia-Pacific data-protection laws.

---

## 6. Your Core Global Privacy Rights

Applying our European/Swiss High-Water Mark worldwide, subject to identity verification and overriding legal-hold preservation duties, you have the right to:
- **Access / Know** whether and what personal data we process about you;
- **Rectify / Correct** inaccurate data;
- **Erase / Delete** your personal data where no valid legal obligation or active abuse-hold preservation applies;
- **Restrict or Object** to processing based on legitimate interests;
- **Withdraw Consent** at any time (without affecting prior lawful processing);
- **Data Portability** where technically applicable.

To exercise any privacy right, email **`privacy@dropnote.ch`**. We respond within **30 days** (or any shorter statutory deadline required in your jurisdiction).

---

## 7. Jurisdiction-Specific Privacy Disclosures

### A. European Economic Area, United Kingdom, Germany & Switzerland
- Processing complies with **EU GDPR**, **UK GDPR**, **German DDG/BDSG**, and **Swiss revDSG**.
- You have the right to lodge a complaint with your supervisory data-protection authority, including the **Swiss Federal Data Protection and Information Commissioner (FDPIC / EDÖB)** or your local EU/German **Landesdatenschutzbeauftragte / BfDI**.

### B. United States (California CCPA/CPRA & State Privacy Laws)
- **No Sale or Sharing:** DropNote **does not "sell"** your personal information and **does not "share"** your personal information for cross-context behavioral advertising, nor have we done so in the preceding 12 months.
- **No Sensitive Data Profiling:** We do not collect biometric data or infer consumer characteristics from sensitive personal information.
- **State Rights:** Residents of California, Virginia, Colorado, Connecticut, Texas, and other US states with comprehensive privacy laws may request access, deletion, correction, or appeal via **`privacy@dropnote.ch`** with zero discrimination.

### C. Turkey (KVKK — Law No. 6698)
- Turkish users hold all rights set out in **Article 11 of Law No. 6698** (learning whether data is processed, requesting information, verifying purpose compliance, knowing domestic/foreign recipients, requesting correction/erasure/destruction under Art. 7, objecting to exclusively automated adverse results, and claiming statutory damages).

### D. Middle East (UAE PDPL 45/2021, Saudi PDPL M/19 & Regional Laws)
- Processing occurs strictly upon clear upfront notice, consent, or statutory security/compliance grounds, with automated breach-response procedures and strict confidentiality protections.

### E. Asia-Pacific (Singapore PDPA, Japan APPI, South Korea PIPA, India DPDP Act 2023)
- **`privacy@dropnote.ch`** serves as our designated Data Protection Officer / Grievance Officer contact.
- Users in India and APAC may withdraw consent, request erasure, or submit a grievance at any time. Individuals under 18 are strictly prohibited from using DropNote.

---

## 8. Changes to This Policy

If we materially change how we collect, retain, or share personal data, we will increment the `Policy Version` and require a fresh one-time consent confirmation before your next drop, reply, or Space join.
