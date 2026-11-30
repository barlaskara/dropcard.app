# 01 · Global Legal & Governance Framework (EU/CH High-Water Mark · USA · Turkey · Middle East · Asia)

> **Disclaimer:** This framework uses **European Union, German, and Swiss law** as DropNote's **Global High-Water Mark** compliance baseline and layers on statutory requirements for the **United States, Turkey, the Middle East, and Asia-Pacific**. Before launching in any target country, have qualified local counsel insert entity registration, local/EU representatives, and statutory contacts, and confirm local regulatory filings (e.g., Turkish KVKK VERBİS thresholds or local representative rules where scale requires).

---

## 1. Global "High-Water Mark" Architecture & Applicable Laws

DropNote targets a **worldwide market** (Europe, Switzerland, the **United States**, **Turkey**, the **Middle East**, and **Asia**). We anchor our engineering and privacy defaults on **Europe and Switzerland** because EU/DE/CH rules enforce the strictest standards for data minimization, consent transparency, purpose separation, and platform safety. Building to this **High-Water Mark** means DropNote already satisfies the core principles of almost every global data-protection act, while adding explicit regional modules where local law adds unique duties:

| Region / Jurisdiction | Primary Statutes | Direct Impact on DropNote |
| :--- | :--- | :--- |
| **European Union (Baseline)** | **GDPR** (Reg. 2016/679), **DSA** (Reg. 2022/2065), **ePrivacy** | Strict legal basis, data minimization, storage limits, Art. 13 layered notice, EU Rep (Art. 27), 1-tap Notice-and-Action reporting (Art. 16), Statements of Reasons (Art. 17), repeat-offender bans (Art. 23). |
| **Germany** | **DDG**, **BDSG**, **JuSchG / JMStV**, **StGB** | Mandatory *Impressum*, Bundesnetzagentur DSA enforcement, strict `18+` youth protection, rapid CSAM/threat takedown & preservation. |
| **Switzerland** | **revDSG / FADP**, **StGB / BÜPF** | Privacy by Design/Default (Art. 7), upfront transparency (Art. 19), criminal-law compliance (StGB Art. 197, threats/extortion), lawful preservation/cooperation. |
| **United States (Main Market)** | **CCPA/CPRA** & state privacy laws (VA, CO, TX, etc.), **COPPA**, **Section 230**, **18 U.S.C. § 2258A (NCMEC)** | Clear Notice at Collection, zero sale/sharing for cross-context behavioral ads, right to know/delete, `<13` strict COPPA ban (reinforced by our global `18+` rule), mandatory federal **NCMEC CyberTipline** reporting if CSAM is ever detected. |
| **Turkey** | **KVKK (Law No. 6698)**, **Law No. 5651** | *Aydınlatma Metni* disclosure prior to processing, strict cross-border transfer safeguards (KVKK Art. 9 SCCs/undertakings), Art. 11 data-subject rights, prompt Law 5651 illegal-content takedowns & representative evaluation at high daily access scale. |
| **Middle East (e.g., UAE, Saudi Arabia, Qatar)** | **UAE PDPL (45/2021)**, **KSA PDPL (M/19)**, **UAE Cybercrime Law (34/2021)** / **KSA Anti-Cyber Crime Law** | Upfront explicit consent, strict cross-border transfer rules, breach notification, and strict local public-decency / anti-defamation / anti-cybercrime rules (greatly de-risked by our **100% text-only, zero-photo/video, zero-link** design). |
| **Asia-Pacific (e.g., Singapore, Japan, South Korea, India)** | **SG PDPA**, **JP APPI**, **KR PIPA**, **India DPDP Act (2023)** | Clear upfront notice & verifiable consent (DPDP `18+` boundary aligns with our global `18+` gate), DPO / Grievance Officer contact SLA, breach notification, and cross-border adequacy/contractual safeguards. |

---

## 2. Core Legal Architecture Rules (Non-Negotiable Invariants)

### Rule L1 · Peer Masking ≠ Platform Anonymity
- **Legal Principle:** Users may remain **anonymous to each other** (no public handle, real name, or profile shown to the stranger), **never unaccountable to the platform** when initiating drops or maintaining ongoing chats.
- **Why:** Accountless, unverified stranger messaging and unowned pre-printed Blank QR pools attract automated spam, QR hijacking, minor grooming, and threats, leaving the operator unable to satisfy DSA Art. 23 (banning repeat offenders) or cooperate with criminal preservation requests.
- **Governance Rule:**
  1. Every **Dropper / Sender** and **Space Host** MUST first pass the **`18+` Consent Gate** and verify a **non-disposable Email OTP** (blocking temporary/burner domains, validating MX records, and hashing the canonical email to `email_hmac`, with zero phone numbers, zero selfies/biometrics, and zero passwords) *before* creating a DropCode note or hosting a Space. Pre-printed unowned Blank QR card pools are prohibited; physical Print Kits (`75 × 45 mm`) are issued solely to business-verified venues (`host.dropnote.ch`), while regular verified users may download static black-and-white double-sided PDF templates.
  2. Immediately after initial Email OTP registration on the PWA, the UI guides the user to enroll an on-device **Passkey (`WebAuthn`)** for 1-tap passwordless sign-in (biometrics remain strictly on-device). If the user declines or switches devices, every subsequent login requires **re-verifying via Email OTP to the same verified email address**.
  3. Peer-facing surfaces NEVER expose the verified email or credential (strangers only see a random alias/generated symbol).

### Rule L2 · Asymmetric Risk Model (Verified Dropper vs. Limited Anonymous Receiver)
- **Legal Principle:** Under EU/DE/CH liability and DSA risk management, the **Dropper** is the *content originator and physical distributor* (highest abuse & spam leverage), whereas a **Receiver** scanning a card they physically found is a *reactive respondent* whose initial surface can be tightly sandboxed.
- **Permitted Receiver Exception:** A Receiver may read an approved note and send up to **2–4 short text replies** without creating an account or verifying, **ONLY IF all five guardrails hold simultaneously**:
  1. **One-time legal acceptance (`18+` + Short/Long Policy & Terms tick)** has been completed.
  2. **Strict message cap (`max 3` replies default, hard-capped at `2–4`, never `7–10`)** — keeping the unverified window to `2–4` messages prevents a bad actor from completing an entire harassment, scam, or offline meetup coordination loop without verified accountability. Step-up verification (Consent Gate + Email OTP / Passkey) triggers immediately before reply `#4` (or `#5`) and before using *Keep Permanently* or *Drop a Note*.
  3. **Zero-handle sandbox** — off-platform handle drops (Telegram/Snap/WhatsApp) are blocked during anonymous replies in addition to the platform-wide text-only / zero-link rules below.
  4. **Pre-delivery automated safety filtering** — toxicity, threats, sexual solicitation, self-harm, and CSAM-risk phrases are blocked *before* delivery.
  5. **Device/IP anti-flood throttling** — prevents scripted brute-force abuse of unverified reply slots.

### Rule L3 · Platform-Wide Strictly Text-Only, Zero-Link & Zero-Media Invariant
- **Legal Principle:** The single largest driver of severe criminal liability under **German StGB (§§ 184b, 184k), Swiss StGB (Art. 197), and EU DSA** on anonymous platforms is visual CSAM, non-consensual explicit imagery/video, and malicious phishing links.
- **Platform-Wide Product Rule (Applies to ALL Users, Notes, 48h Chats, and Kept Chats):**
  1. **Strictly Text-Based Only:** DropNote supports plain written text exclusively (`text/plain`).
  2. **No Photo or Video Sharing:** Image uploads, video sharing, voice/audio clips, GIFs, stickers, and file attachments are **completely disabled across the entire platform** (both before and after verification or *Keep*).
  3. **No Links Anywhere:** External URLs, domains, IP links, URL shorteners, and clickable hyperlinks are **strictly prohibited and technically blocked in every note and every message**—eliminating QR-to-phishing redirects and off-site malware traps.

### Rule L4 · Strict `18+` Age Boundary & Youth Protection (Why Under-18 Cannot Be Permitted)
- **Positioning:** DropNote MUST operate strictly as an **18+ platform** worldwide. Even though content is 100% text-only, four legal and safety barriers prohibit allowing under-18 users:
  1. **Physical Proximity + Anonymous Contact Risk:** Cards and Spaces prove real-world physical proximity; mixing adults and minors creates acute grooming, stalking, and offline meetup liability under German (*StGB*), Swiss (*StGB*), and US criminal laws.
  2. **Mandatory Parental Consent Statutes:** **GDPR Art. 8** (under 16 in Germany), **US COPPA** (<13), and **India DPDP Act (2023)** (<18) forbid processing personal identifiers (email addresses, Passkey credentials, device tokens, 6-month compliance logs) from minors without verifiable parental consent.
  3. **EU DSA Art. 28 & German *JMStV / JuSchG*:** Minors-accessible platforms face heightened youth-safety design mandates prohibiting default stranger contact and proximity discovery.
  4. **App Store Rules & "Tinder-Like" Spaces:** Apple App Store and Google Play classify proximity venue check-ins and drink-gifting social apps as **17+/18+**.
- **Operational Controls (Zero Selfies Required):**
  - Mandatory `18+` declaration inside the one-time `Consent Gate`.
  - **Automated Under-18 Self-Disclosure Blocker:** Pre-delivery text filters scan for minor age self-disclosures (*"I'm 16"*, *"17yo"*, *"high school"*, *"under 18"*); matches immediately auto-lock the chat, revoke Space presence, and trigger the **Under-18 Immediate Exit** screen.
  - **Explicit Under-18 Immediate Exit Directive:** Both pre-entry notices and the chat **`Help` / `Report`** menu instruct minors: *"If you are under 18, throw away the DropCode, leave the chat, and leave this application immediately."*
  - Print Kit guidelines and venue partner agreements explicitly **prohibit** placing flyers or DropCode cards inside schools, youth centers, or under-18 spaces.
  - Zero gamified youth-targeted rewards or public discovery feeds accessible to minors.

### Rule L5 · Resolving the "48h User Removal vs. 6-Month Compliance Retention" Rule Under EU/German Law

> [!WARNING]
> **Critical GDPR / German Constitutional Constraint:** Under **GDPR Art. 5(1)(e)** (storage limitation) and European Court of Justice / German Constitutional Court (*Vorratsdatenspeicherung*) principles, keeping all private chat contents for 6 months *without clear legal basis, strict purpose isolation, or justification*—or for marketing/product analytics—is unlawful.

To legally honor your requirement (**remove chats for users at 48 hours, retain compliance logs for 6 months**) across the EU, Germany, and Switzerland, the retention model MUST obey five strict governance constraints:

1. **Strict Purpose & Logical Separation ("Compliance Vault", not "User Backup"):**
   - **Active Operational Database (`0–48h`):** Powers user chat delivery. At `48h` (unless mutually Kept), messages and keys are **permanently deleted from user UIs and operational tables**. Users cannot recover expired 48h chats.
   - **Isolated Compliance Vault (`Day 0–Day 180`):** Stores an encrypted, immutable safety & accountability record strictly for **(a) investigating abuse/harassment/DSA reports**, **(b) enforcing repeat-offender bans**, and **(c) fulfilling lawful judicial/police preservation & disclosure orders**.
2. **Explicit Legal Basis (GDPR Art. 6 & revDSG Art. 31):**
   - **Legitimate Interest (GDPR Art. 6(1)(f)):** Preventing severe abuse, fraud, threats, underage exploitation, and repeat-offender ban evasion in an ephemeral physical-to-digital messaging service where harm is often reported *days or weeks after a 48h window closes*.
   - **Legal Obligation (GDPR Art. 6(1)(c)):** Compliance with DSA illegal-content handling, preservation upon report, and binding judicial orders.
   - *(Document a written **Legitimate Interest Assessment (LIA)** and **Data Protection Impact Assessment (DPIA)** before EU/DE launch—mandatory under GDPR Art. 35 for large-scale/sensitive/location or anonymous communication processing.)*
3. **Full Transparency in Both Short & Long Notices:**
   - Users MUST be told plainly **before** dropping or replying: *"Chats disappear for users after 48 hours. Encrypted safety & compliance logs are retained strictly for up to 6 months to investigate abuse or comply with legal orders, then permanently deleted."* (Never promise `"zero server traces ever"` when 6-month retention exists—that would constitute deceptive processing under GDPR Art. 5(1)(a) & UWG!).
4. **Envelope Encryption & Zero-Standing Access:**
   - Compliance Vault rows are encrypted at rest with separate KMS keys inaccessible to product engineers or standard admin UIs.
   - Decryption requires a **documented ticket** (Report ID, Abuse Flag, or Verified Law Enforcement Order) + dual-person compliance audit log.
5. **Automatic Hard Purge at Day 180 (Legal Hold Exception Only):**
   - An automated daily TTL job permanently shreds Vault records older than **180 days**, **EXCEPT** records flagged `legal_hold = true` due to an active abuse investigation or official preservation order.

### Rule L6 · Receiver Autonomy, "Do You Need Help?" Safety Controls & DSA Governance
- **Zero-Obligation Receiver Confidence (Physical & Digital):** Every pre-scan/onboarding notice and Print Kit flyer/guide reassures recipients that **there is zero obligation to scan a card or reply**: if someone unreliable hands you a note, you dislike the person, or you feel threatened or uncomfortable, **throw the note away**.
- **Persistent "Do you need help?" In-Chat Menu:** Every note preview and active chat screen exposes a visible **"Do you need help?"** safety option giving the user four immediate, frictionless powers:
  1. **Leave / Drop Chat Immediately:** Exit and permanently sever the chat at any moment with zero penalty or notice required.
  2. **1-Tap Report & Block (DSA Art. 16):** Report harassment, threats, underage risk, or spam (*Illegal content / Threats*, *Harassment*, *Underage / Exploitation*, *Spam / Scam*, *Other*). Reporting immediately locks the conversation for the reporter, blocks the sender, and sets `legal_hold = true` on the 6-month Compliance Vault record.
  3. **Under-18 Immediate Exit:** Explicit self-exit path instructing anyone under 18 to leave the chat, discard the DropCode, and exit the app immediately (clearing local chat/sandbox session).
  4. **Call Help Options (Global Emergency & Crisis Support):** Direct one-tap emergency and victim/crisis helplines localized by region—covering Europe (`112`, DE `110` / `116 016` / `116 111`), Switzerland (`117`, `143`, `147`), **USA (`911`, `988` Crisis Lifeline)**, **Turkey (`112`, *Alo 183*)**, **Middle East (`999` UAE / `911`/`999` KSA)**, and **Asia (`999` SG / `110`/`119` JP / `112` IN)**.
- **Notice, Appeals & Mandatory CSAM Escalation:** When a DropNote or verified account is blocked/removed, deliver an automated in-app/email **Statement of Reasons** (DSA Art. 17) with appeal contact (`safety@dropnote.ch`). Any confirmed minor-exploitation or CSAM text pattern triggers immediate zero-tolerance ban, `legal_hold = true`, and statutory reporting to relevant authorities (**NCMEC CyberTipline** for US nexus under `18 U.S.C. § 2258A`, EU/DE/CH police, or local national hotlines).
- **Governance Ownership:** Designate:
  - **Safety & DSA Officer** (`safety@dropnote.ch` — 24h SLA on severe threats/CSAM reports).
  - **Data Protection Contact / EU Representative** (`privacy@dropnote.ch` — GDPR Art. 15–22 & revDSG Art. 25 requests within 30 days).
  - **Abuse Ban Escalation Policy** (3-strike soft warn for borderline spam; immediate permanent ban across canonical `email_hmac` + device token for threats, hate speech, sexual harassment, link evasion, or any minor-risk trigger).

### Rule L7 · Layered Consent & Location Minimization
- **One-Time Consent Gate (Drop, Scan, and Space Entry):** Users see a **Short Inline Notice** on Drop, Scan, or **Joining a Space** and must tick **one checkbox** confirming `18+` + acceptance of the **Full Privacy Policy** and **Full Terms of Use** before their first drop, first anonymous reply, or first Space entry. Subsequent drops, scans, or Space check-ins do not re-prompt unless `terms_version` or `privacy_version` increases.
- **Location Lock Minimization:** GPS proximity locks are optional, disabled by default, coerced to a coarse minimum radius (`≥ 300 m`), and raw user coordinates are **never shared** with peers or retained beyond note expiry (`48h` max, omitted from the 6-month chat text vault unless required for a specific safety report).

### Rule L8 · Dedicated Host Portal (`host.dropnote.ch`) & Digital Spaces (Events, Parties, Festivals, Cafés, Bars & Libraries)
When a venue, organizer, or institution creates a **Digital Space** (pool) via **Host Mode (`host.dropnote.ch`)**—such as a café, bar, party, festival, or a dedicated 18+ digital space section in a library—members inside that Space can see each other's presence, share Space-bound posts, and exchange venue offers. This enforces six governance rules:
1. **Mandatory Pre-Join Privacy Policy & Visibility Consent:**
   - A visitor **cannot** join a Space, check into its live presence list, or become visible to other Space members without first completing the **one-time `18+` + Privacy Policy & Terms tick** AND seeing a clear pre-join disclosure naming the Space and stating that fellow members inside that Space can view their status-adapted abstract avatar, generated alias, and plain-text Space status until they leave.
2. **Dedicated Host Portal (`host.dropnote.ch`) & Business Verification (KYB):**
   - Host Mode operates in a separate business portal (`host.dropnote.ch`). Before activating commercial Spaces, selling/issuing gift cards, or receiving payouts, a Host must complete personal verification (Rule L1) **and** submit business details (legal venue/company name, physical address, tax/registration ID, payout bank details) for **Business Verification (KYB)** plus accept Host Governance Terms.
3. **Strict 18+ Venue & Library Section Rule (JMStV/JuSchG & Swiss StGB):**
   - **Bars, Clubs, Parties, 18+ Festivals, and Cafés:** Allowed where adult attendance is standard; QR posters must still display the `18+` badge.
   - **Libraries, Campuses & Mixed-Age Public Venues:** DropNote Spaces may **only** be offered inside **explicitly adult (18+) sections** (e.g., university reading rooms, 18+ social study lounges) with clear *"18+ Digital Space Only"* signage—never inside children's, school, or teen library sections.
4. **Mandatory In-Space Status, Context-Adaptive Avatar & Text-Only Feed Moderation:**
   - Each member entering a Space sets a **short plain-text status once** (e.g., *"reading book"*), which updates their **system-generated abstract avatar** (zero user photos/selfies).
   - Space-bound **public posts, likes, and comments** are strictly plain text (zero links, zero photos/videos), pre-filtered synchronously, and **fully moderated by the verified Host** (hide/delete any post or comment, remove members, pause feed) while preserving direct member DSA Art. 16 reporting to DropNote.
5. **Instant Exit & Mutual Contact (`Keep`) Rules:**
   - Members can **Leave** the Space or open the **`Help` / `Report`** menu at any instant to vanish from Space visibility immediately. Matched pairs may **mutually add each other to persistent Contacts (`Keep`)** for future text-only messaging or planning a return visit—never auto-added without bilateral consent.
6. **Venue Counter-Passes, Gift Cards, Puzzle Check-In Cards, Split-Payment Offers & Treat Escrow Compliance:**
   - Venue drink/dessert offers, fixed-price gift cards (e.g., €4 credit), discounted **Pair Gift Cards**—whether **`Initiator Pays`** or **`Split Payment`**—café-sponsored dual-use discount DropCards, and Host-distributed **playful Check-In / Puzzle Cards** must run strictly via first-party DropNote checkout/Host-redemption UI (no user-pasted PayPal/Venmo/TWINT links). The initiator sets beforehand whether private/no-chat acceptance is permitted or whether accepting opens a chat; regardless, the recipient retains **zero obligation to participate, match, reply, or meet** (`Decline` auto-refunds payment holds), and any recipient `table_number` remains **100% hidden from the initiator**.
