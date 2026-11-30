# 02 · Conceptual Business & Market Framework

This framework defines DropNote’s **Real-World Physical-to-Digital Positioning**, **Asymmetric Friction Funnel**, and **B2B2C Host Portal (`host.dropnote.ch`) & Space Commerce Operating Model**, aligned 100% with the Legal & Governance Framework.

---

## 1. Core Product Positioning: Intentional Real-World Proximity (`dropnote.ch`)

Unlike generic online chat rooms or radius-wide anonymous broadcast feeds, DropNote is built strictly for **intentional, real-world physical presence**:
- **1-to-1 / Table-Level Physical Handoff:** Designed around handing or leaving a **mini-tarot-sized `75 × 45 mm` (`7.5 × 4.5 cm`, front & back printed)** DropCard—featuring an **optional open handwritten note area**—or connecting inside the exact venue where both people are physically present right now.
- **Cold-Start Friendly:** Works immediately with **just 2 people** in the same café, restaurant, bar, event, or `18+` adult lounge—never requiring thousands of local app users.
- **Minimal Moderation Surface & Anti-QR-Tampering:** Strictly text-only (`text/plain`), zero links/URLs, zero photos/videos, verified initiators/hosts, and **zero unowned pre-printed Blank QR cards** (eliminating QR hijacking/tampering risks).
- **Venue-Special Print Kits + Self-Print Consumer PDFs:** Official **Print Kits** (`75 × 45 mm` front & back cardstock decks) are reserved **exclusively for verified venues and event hosts (`host.dropnote.ch`)**, keeping DropCards special to **public, moderated spaces** where meeting IRL is safer. Other registered users can download **static black-and-white double-sided PDF card templates** from `dropnote.ch` (also with an optional open note area).

---

## 2. How the Asymmetric Friction Model Protects Both Growth & Legality

A common mistake in compliant social apps is putting heavy login walls in front of **both** sides—killing physical pickup conversion (`Scan-to-Reply`). DropNote resolves this with **Asymmetric Friction**:

```
  [ DROPPER (Verified) ]                          [ RECEIVER (Frictionless Entry) ]
  ──────────────────────                          ─────────────────────────────────
  • High leverage (creates notes /                • Reacting to a DropCard found IRL
    uses venue DropCards or B&W PDF template)     • 1-tap Short Notice + One-Time Terms Tick
  • Verifies once via Email OTP + Passkey         • Reads text note immediately (no account!)
  • Strictly text-only (no links/media)           • Sends 2–4 text-only replies (no links/media)
  • Zero PII exposed to Receiver                  • Prompted to verify ONLY at msg #4/#5 or Keep
```

### Why This Asymmetric Funnel Wins Commercially
1. **Eliminates Pre-Printed QR Hijacking & Spam:** Removing unowned pre-printed Blank QR pools stops sticker-swap tampering and anonymous batch farming—**only verified users/venues** can activate notes (`DropCode`), with venue Print Kits strictly issued after **Host Business Verification**.
2. **Preserves Street & Café Pickup Magic:** A stranger handed a `75 × 45 mm` front-and-back printed card (or B&W template card) only needs **one checkbox tick** (first time only) to read the note and reply 2–4 times—zero download, zero password, zero sign-up wall upfront.
3. **Natural Conversion into Verified Network:** Once the Receiver is genuinely engaged (3+ messages exchanged or tapping *Keep Permanently* or wanting to *Drop* their own card), a 15-second verification step has **high completion** because value has already been proven.
4. **High Receiver & Venue Confidence:** Recipients are explicitly assured they have **zero obligation to scan or reply**—if someone unreliable hands them a note or they feel uneasy, they can simply throw the card away, or use the in-chat **"Do you need help?"** menu anytime to Leave/Drop the chat, Report, or access emergency/support helplines. Keeping official physical DropCards anchored to **public, moderated venues** makes real-world meetups significantly safer and protects partner café/festival reputations.

---

## 3. Target Market, Commercial User Flows & B2B2C Revenue Model

Rather than competing with Meta/TikTok for cheap consumer ad impressions, DropNote pairs organic consumer virality (`DropCode Cards`) with **Host Mode Digital Spaces** across physical venues. Venues do not pay for software alone—they pay for **higher drink/food orders, longer dwell time, and zero-effort social buzz**.

### A. Dedicated Host Portal (`host.dropnote.ch`) & Space Interaction Operating Model

To separate B2B merchant operations from the consumer PWA, **Host Mode moves into its own dedicated subdomain/area (`host.dropnote.ch`)**. A venue or organizer must submit **business information** (legal entity/venue name, address, tax/VAT or trade ID, payout account, authorized representative) and pass **Business Verification (KYB)** *before* activating commercial Spaces, moderating feeds, or creating/redeeming offers.

#### 1. Mandatory In-Space Status & Context-Adaptive Avatar ("Who Is Who" IRL)
- Upon joining a Space via the `Consent Gate` (`18+`), **every participant must enter a short plain-text status once** (e.g., *"reading book"*, *"working with headphones"*, *"trying the cheesecake"*).
- DropNote automatically updates their **system-generated abstract avatar** to reflect that status (e.g., book/coffee/music visual cue + alias—still zero uploaded photos or selfies), giving people physically inside the same venue an intuitive clue **who is who** without sacrificing privacy.

#### 2. Host-Moderated, Space-Bound Public Post, Like & Comment Feed
- Members checked into a Space can publish **strictly text-only, Space-bound public posts** (e.g., *"Hey, the tiramisu is very nice today"*), **like**, and **comment** (zero photos/videos, zero links).
- **Full Host Control:** The verified Host controls **every post and comment** in their Space inside `host.dropnote.ch` (approve/pin/hide/delete posts or comments, mute/remove members, or pause posting), backed by DropNote's pre-delivery safety filters and 1-tap DSA reporting.

#### 3. Generic Space Interaction, Payment Modes & Host Gift Card Engine
Verified venues offer **double-sided `75 × 45 mm` mini-tarot DropCard Print Kits** (with an **optional open handwritten note area**, no pre-printed Blank QRs) or a **DropNote Space QR stand** (`/join/:poolId`). Regular registered users outside venues can download **static black-and-white double-sided PDF card templates** from `dropnote.ch` (also supporting an optional open note area), preserving official printed DropCards as a special feature of moderated venues and events.

1. **Matched-Pair "Counter Pass" (Zero POS Integration — Day-1 MVP):**
   - Verified Host defines a pair perk in `host.dropnote.ch` (e.g., *"2-for-1 Espresso / Spritz"*). Unlocks only after `>= 2` exchanged replies and renders a **60-second animated single-use voucher** at the counter.
2. **Generic Member-to-Member Offers (Drinks, Host Gift Cards & Pre-Set Acceptance Rules):**
   - `Member A` taps `Member B` inside the Space and initiates a physical venue offer—whether a menu drink/dessert, a **fixed-price Host Gift Card (e.g., €4 credit)**, or a **discounted Pair Gift Card** built by the Host specifically for two matched guests (e.g., *"2× Tiramisu + Coffee Pair Card for €12"*).
   - **`Member A` selects the Payment Mode:**
     - **`Initiator Pays (100% Treat)`** — `Member A` authorizes the full amount via **Apple Pay / Google Pay / TWINT / Card** (+ small DropNote fee); funds are held until `Member B` accepts.
     - **`Split Payment Offer (50/50 or Custom Split)`** — `Member A` offers a shared experience (e.g., discounted Pair Gift Card) where each pays their own portion upon acceptance.
   - **Zero-Obligation Acceptance (`Inviter-Configured Mode Beforehand`):**
     - Because the paying Inviter (`Member A`) may feel frustrated or misled if someone accepts a paid drink and refuses to chat at all, **`Member A` chooses the acceptance rule *before* sending the offer**:
       - **`Chat-Linked Offer (Chat Expected on Accept)`** *(default for treats paid 100% by `Member A`)* — Tells `Member B` clearly upfront: *"Accepting unlocks this drink/gift card and opens a text chat."*
       - **`Allow Private / No-Chat Acceptance`** *(optional toggle set by `Member A`)* — Lets `Member B` accept the treat privately with zero chat obligation.
     - **Zero Pressure for `Member B`:** `Member B` still has **complete zero obligation**—tapping **`Decline` (or `Help / Report`)** silently cancels and auto-refunds `Member A`’s payment hold (`€0` charged), preventing both coerced chatting and unpaid ghosting conflicts.
   - **Waiter-Free Fulfillment & Host Redemption (`host.dropnote.ch`):**
     - *Host Gift Card / Pair Gift Card Redemption:* The Host validates and redeems the digital gift card directly in `host.dropnote.ch` (1-tap redeem or animated 4-digit bar/counter code `#4829`).
     - *Sit-Down Hidden Table Delivery:* If enabled, `Member B` enters a **table number kept 100% hidden from `Member A`**, routing the pre-paid ticket solely to the venue's staff tablet (*"Pre-paid via DropNote → Deliver to Table 7"*)—no talking to waiters, no walking over awkwardly, and no paper notes.
3. **Playful Check-In & Puzzle Card Games (With Opt-In Non-Intrusive Hospitality Guardrails):**
   - Upon Space check-in (at cafés, parties, singles nights, festivals, or events), the **Host can distribute playful physical or digital Check-In Cards**—such as **Puzzle Card halves**, matching symbol/riddle pairs, or complementary trivia cards.
   - **In-App Match Before Approaching (Protects Quiet & Older Customers):** To avoid annoying older regulars or non-participating café guests who do not know DropNote, Hosts place cards in an **optional counter/game tray or host opt-in evening sessions** (never forced onto every bill/table), and **attendees pair their puzzle cards inside the Space first** before walking up (approach each other or meet at the counter.) —ensuring zero cold interruptions of uninterested customers.
   - **Matched Pair Reward:** When two opted-in attendees pair their matching Puzzle Cards inside the Space, the Host automatically unlocks a **venue discount or discounted Gift Card / Pair Gift Card** redeemable at the venue (`host.dropnote.ch`), and the pair can optionally add each other to **Contacts (`Keep`)** afterward.
4. **Café- & Restaurant-Sponsored Dual-Use DropCards (Text Chat + Venue Discount):**
   - Partner cafés and restaurants distribute **special sponsored `75 × 45 mm` front-and-back printed DropCards** (with an optional open handwritten note box). These cards serve **both** as a real-world **1-to-1 text-chat card** *and* as a **redeemable discount pass** at the sponsoring café or partner restaurant (e.g., *"Use this card to start a chat or bring it to [Partner Bistro] for 15% off / €4 drink credit"*).
5. **Mutual Match-Up → Persistent Contact (`Keep` for Next Time):**
   - Once two members connect through an accepted offer, Puzzle match, Pair Gift Card, or chat, **both can mutually add each other as a permanent DropNote Contact (`Keep`)**—allowing them to keep texting later (strictly text-only, zero links/media) or coordinate coming back to the venue together next time.
6. **Receipt-Triggered "VIP DropCard" & Event Ticket Bundles:**
   - Guests spending over a venue threshold (e.g., €20+ tab) receive a physical **Venue DropCard** unlocking bonus Keep slots or event entry; organizers bundle **€15–€30 tickets** with printed DropCard decks and `18+` Event Space access.

---

### B. Monetization Tiers (B2B2C Venues, Sponsors & Optional Consumer Pro)

### Tier 1 · Hospitality, Cafés, Bars, Restaurants & 18+ Library Digital Spaces
- **SaaS + Venue-Only Print Kit Reorders ("Razor & Blade"):** **€29–€99/mo** (or **€49–€299/mo** full venue pack) for `host.dropnote.ch` analytics, table QR stands, Puzzle Card kits, and Counter-Pass / Gift Card / Treat Escrow tools, **plus high-margin recurring Print Kit reorders** (250–1,000 custom **`75 × 45 mm` front-and-back printed** DropCards sold exclusively to verified venues at €59–€129/pack).
- **"Quiet Connect" Community Licenses (Co-Working & 18+ Library Lounges):** **€500–€2,500/yr** annual license for adult university/library study lounges and co-working hubs where spoken interruptions are discouraged.

### Tier 2 · Festivals, Parties, Conferences, Hostels & Campus Events (`18+`)
- **Turnkey Event Kits (€199–€1,500/event):** Ready-to-deploy Space QR posters (`18+` compliant signage), custom `75 × 45 mm` DropCard & Puzzle Card starter packs, matched-pair bar perks, live aggregate visitor stats, and Host moderation dashboards for orientation weeks, singles nights, music festivals, and conferences.

### Tier 3 · Café-Sponsored & Brand-Activated Physical Decks ("Zero Feed Ads")
- **Sponsored Table & Restaurant Decks (€2,000–€25,000/campaign or local co-op):** Cafés, restaurants, and beverage/culture brands sponsor limited-edition **`75 × 45 mm` front-and-back DropCards** placed across 50–200 partner venues—functioning simultaneously for **1-to-1 text chat** and as a **restaurant/café discount voucher** (*"Chat on DropNote + get 15% off or a €4 treat at [Sponsor Restaurant]"*), with **zero invasive banner ads** and zero GDPR ad-tech tracking.

### Tier 4 · Consumer Pro (Optional High-Margin Layer)
- Downloading **static black-and-white double-sided PDF card templates**, scanning, joining Spaces, and initial 2–4 replies stay 100% free; verified power users can pay **€2.99–€4.99/mo** (or **€0.99 micro-passes**) for extra simultaneous **Keep** connections or extending 48h chats to 7 days before deciding to Keep (while physical Print Kits remain exclusive to verified venues/events).

---

## 4. North-Star Metrics to Validate Before Scaling

1. **Scan-to-Reply Conversion (`Target ≥ 25%`):** Percentage of physical card scans that turn into at least 1 reply.
2. **Anonymous-to-Verified Upgrade (`Target ≥ 35%` of active 3-reply chats):** Receivers who verify at reply #4 or *Keep* to continue talking.
3. **Repeat Verified Dropper Rate (`Target ≥ 30%` W2 retention):** Verified Droppers who leave a second/third card within 14 days.
4. **Venue Reorder / Flyer Retention Rate (`Target ≥ 60%` at Day 60):** Partner cafés/events actively keeping DropNote cards on tables, Puzzle Cards, or QR stands active.
5. **Offer / Gift Card & Puzzle-Match Redemption Rate:** Share of Space check-ins that trigger a Puzzle Card match, Counter Pass, Gift Card, or Treat order.
6. **Abuse / Safety Incident Rate (`Ceiling < 0.5%`):** Kept minimal via Email OTP/Passkey verification, strictly text-only / zero-link / zero-media architecture across the entire platform, Host post/comment moderation, and pre-delivery AI safety filtering.
