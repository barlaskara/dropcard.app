# DropNote Compliance, Strategy & Architecture Blueprint

**Domain:** `dropnote.ch` · **Target Markets:** Global (Europe, Switzerland, USA, Turkey, Middle East & Asia)  
**Compliance Baseline:** EU (GDPR, DSA, ePrivacy), Germany (DDG, BDSG, JMStV) & Switzerland (revDSG/FADP) as the **Global High-Water Mark**, layered with US, Turkish, Middle Eastern & APAC privacy/safety statutes  
**Status:** Strategic & Architectural Blueprint (Pre-Implementation Review)

---

## Purpose of This Package

This folder aligns all legal, product-strategy, operating-model, and engineering decisions for **DropNote** in strict **top-down order**. Because **Europe and Switzerland enforce the world's strictest data-protection and platform-safety laws**, designing DropNote to meet the **EU/German/Swiss baseline first** allows seamless global expansion into the **USA, Turkey, the Middle East, and Asia** without rebuilding core architecture or contradicting local laws:

```
  ┌─────────────────────────────────────────────────────────────────────┐
  │ 1. GLOBAL LEGAL & GOVERNANCE FRAMEWORK (Highest Authority)          │
  │    EU/CH High-Water Mark (GDPR/DSA/revDSG) + US (CCPA/COPPA/NCMEC)  │
  │    + Turkey (KVKK/5651) + Middle East (PDPL) + Asia (PDPA/APPI/DPDP)│
  └──────────────────────────────────┬──────────────────────────────────┘
                                     ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ 2. CONCEPTUAL BUSINESS OPERATING FRAMEWORK (Product & Monetization)  │
  │    IRL Proximity · Host Portal (host.dropnote.ch) · Puzzle Cards    │
  │    Waiter-Free Offers, Gift Cards & Split Payments                  │
  └──────────────────────────────────┬──────────────────────────────────┘
                                     ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ 3. TECHNICAL FRAMEWORK           (Implementation Blueprint)         │
  │    Verified Dropper/Host · 2–4 Msg Anon Receiver · Spaces Consent   │
  │    48h UX vs 180d Compliance Vault · Global Residency & Localization│
  └──────────────────────────────────┬──────────────────────────────────┘
                                     ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ 4. LEGAL COPY & CONSENT UX       (Short Notice + Full Policy/Terms) │
  │    One-Time Versioned Tick (Drop / Scan / Join Space) · Global Law  │
  └─────────────────────────────────────────────────────────────────────┘
```

---

## Documents in This Folder

| Document | Focus |
| :--- | :--- |
| **`01-legal-and-governance-framework.md`** | Global High-Water Mark strategy: EU (GDPR/DSA), Germany (DDG/JMStV/StGB), Switzerland (revDSG) layered with USA (CCPA/CPRA, COPPA, Sec. 230, NCMEC), Turkey (KVKK/5651), Middle East (UAE/KSA PDPL & cybercrime), and Asia (SG PDPA, JP APPI, KR PIPA, IN DPDP); `18+` barriers & `2–4` vs `7–10` reply cap; Host Mode & Spaces; 48h UX vs. 6-month compliance vault. |
| **`02-business-and-market-framework.md`** | Real-world IRL proximity positioning, **`75 × 45 mm`** double-sided mini-tarot cards (venue-only Print Kits vs. static B&W PDF templates for regular users; zero pre-printed Blank QRs), dedicated **Host Portal (`host.dropnote.ch`)** KYB & Space model, generic `Initiator Pays` / `Split Payment` offers with inviter-configured acceptance mode, café-sponsored dual-use discount DropCards, **Playful Check-In / Puzzle Card icebreakers** (with non-intrusive venue guardrails), mutual `Keep` contacts, and Monetization Tiers 1–4. |
| **`03-technical-framework.md`** | System architecture for PWA `18+` Consent-Gated sign-up, Non-Disposable Email OTP + Guided Passkey (`WebAuthn` with Email OTP fallback, zero phone numbers/selfies/passwords), frictionless 2–4 message Receiver capability tokens, Automated Under-18 Self-Disclosure Blocker, Host Mode & Space pre-join Privacy Policy gate, `Counter Pass` & waiter-free `Treat Escrow` (`table_number` isolation, `allow_private_accept`), dual `48h Active` vs. `180-day KMS-Encrypted Compliance Vault`, and global multi-region residency. |
| **`04-privacy-policy-and-terms.md`** | Ready-to-integrate **Short Just-in-Time Notice**, **One-Time Consent Checkbox** flow, **Global Privacy Policy** (GDPR/revDSG + CCPA/CPRA + KVKK + MENA/APAC, including `treat_orders`), and **Global Terms of Use** for international legal counsel sign-off. |

---

## Cross-Layer Alignment Matrix (Zero Contradictions Check)

| Core Requirement | Legal Rule (Layer 1) | Business Logic (Layer 2) | Technical Mechanism (Layer 3) |
| :--- | :--- | :--- | :--- |
| **Global High-Water Mark Privacy** | EU GDPR + Swiss revDSG serve as strict baseline; regional modules add US CCPA ("Do Not Sell/Share"), Turkey KVKK, MENA PDPL & APAC DPDP/PDPA/APPI rights. | Build once, deploy cleanly across Europe, USA, Turkey, Middle East, and Asia without regional compliance rewrites. | Privacy-by-default DB design, zero ad tracking/data sales, regional transfer/residency tags & global rights routing. |
| **Dropper & Host must verify; peer stays masked** | Platform must stop spam, bots, fake venue pools & QR tampering under DSA/NCMEC/Law 5651/cybercrime rules without exposing PII to strangers (no phone numbers, no selfies). | Protects trust & safety while keeping anonymous social spark intact with zero SMS friction/cost. | Pre-registration `18+` Consent Gate + Non-Disposable Email OTP (burner/MX filter + `email_hmac`) + Guided on-device `Passkey` (`WebAuthn`) or same-email OTP fallback; peers see generated `ephemeral_alias` only. |
| **Receiver sends 2–4 msgs without account (never 7–10)** | Low-risk limited reply sandbox permitted if strictly text-only, link-free, media-free, moderated pre-delivery, and subject to sender consent (`2–4` prevents unverified meetup/harassment loops). | Eliminates pickup friction so Scan-to-Reply conversion stays high (`>25%` target). | Signed `receiver_sandbox_token` scoped to 1 `chat_id`, max `3` (2–4) text-only messages before step-up verification. |
| **Host Mode (`host.dropnote.ch`) & Digital Spaces** | Members accept Privacy Policy & `18+` terms *before* entering; Hosts pass personal + **Business Verification (KYB)** on `host.dropnote.ch` and moderate Space-bound feeds under DSA/18+ rules. | Lets venues manage spaces, moderate posts/comments, and drive IRL clues via mandatory in-Space status + status-adapted avatars without photo uploads. | Separate `host.dropnote.ch` portal (`kyb_status = verified`), pre-join `Consent Gate`, mandatory Space `status` driving abstract avatar, Host-moderated `space_posts`/`comments`, 1-tap Leave. |
| **Venue Offers, Gift Cards, Puzzle Cards & Mutual Contacts** | First-party checkout only (zero payment links in chat); inviter sets acceptance rule upfront; recipient `table_number` hidden; bilateral consent for `Keep` contacts. | Supports drinks, €4 Gift Cards, discounted Pair Gift Cards, split payments, café-sponsored dual-use discount DropCards, **Host Check-In Puzzle Cards** (opt-in tray/app-match before walking up), and mutual `Keep` contacts. | `Counter Pass` + `space_offers`/`gift_cards` (`initiator_pays` vs `split_payment`, `allow_private_accept`), `checkin_puzzle_cards`, Host redemption in `host.dropnote.ch`, hidden `table_number`, mutual `Keep` contact link. |
| **Text-only platform (no links, no photos, no videos)** | Eliminates image/video CSAM, non-consensual intimate imagery, malware uploads, URL phishing, and MENA/APAC visual indecency exposure across the entire service. | Keeps moderation costs low and protects café/library/festival partner brands globally. | Platform-wide `text/plain` schema (zero media upload endpoints/buckets, generated abstract Space avatars), strict URL/domain blocker on all notes, captions, and chats. |
| **48h user deletion vs. 6-month legal retention** | Blanket retention for ads/profiling violates GDPR Art. 5(1)(e); isolated, encrypted safety/legal-compliance vault with explicit upfront notice & hard Day-180 purge complies globally. | Preserves ephemeral consumer promise ("gone in 48h") while satisfying police/DSA/judicial preservation & anti-abuse auditability. | Operational `chats/messages` purge at `48h`; isolated write-once `compliance_vault` stores encrypted text/metadata records for `180 days` with audit-logged admin-only legal hold. |
| **Short + Long Policy one-time tick** | GDPR Art. 13, revDSG Art. 19, KVKK *Aydınlatma*, CCPA Notice at Collection, and DPDP clear-notice rules require transparent layered notice before first processing. | Zero repeat friction after first acceptance (`one-time tick`) across Drop, Scan, and Space Check-In. | Versioned `consent_version` stored locally + server-side; prompts once per user/device unless terms materially change. |
| **Receiver confidence, Help drawer & 18+ exit** | Global youth protection (JMStV, COPPA, DPDP), DSA Art. 16 reporting, and voluntary participation with zero coercion. | Builds street-level pickup confidence and protects café/festival/library guests from unwanted contact. | Zero-obligation Scan/Throw-away notice; persistent **"Do you need help?"** menu (Leave/Drop chat or Space, Report, Under-18 Exit, locale-aware Helpline `tel:` buttons). |
| **No minors / Automated Age-Cue Blocker / coarse proximity** | Strict compliance with EU/DE JMStV, GDPR Art. 8, US COPPA, India DPDP (`18+`) + physical-proximity grooming prevention + GDPR Art. 5(1)(c) minimization. | Keeps venues (cafés/libraries/festivals) and App Store ratings safe to deploy physical cards without brand or regulatory risk. | `18+` declaration in `Consent Gate`, pre-delivery **Automated Under-18 Self-Disclosure Blocker** (zero selfies), venue placement rules, coarse (`>=300m`) optional GPS only. |
