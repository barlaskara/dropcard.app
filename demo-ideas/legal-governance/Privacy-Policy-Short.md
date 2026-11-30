# DropNote — Short Privacy & Safety Notice (Just-in-Time Disclosure)

**Version:** `2026-11-v1` · **Display Context:** First Drop, First Card Scan, First Space Join (`/spaces` / `/join/:poolId`), or Host Space Creation.

---

## 1. User-Facing Inline Notice Copy

> ### Before you Drop, Reply, or Join a Space on DropNote (`dropnote.ch`)
>
> - **Your Choice — Zero Obligation:** If you received a physical card from someone unreliable, someone you do not like, or if you feel uncomfortable or under threat, **simply throw the note away**. You have **no obligation** to scan it, join a Space, or reply. Inside any chat or Space, tap **"Do you need help?"** at any time to **leave or drop the chat/Space**, **report it**, or **call emergency & support helplines**.
> - **Adults Only (`18+`) & Immediate Under-18 Exit:** DropNote is strictly for adults **18 and older**—including all café, bar, party, event, festival, and adult library Spaces. **If you are under 18, throw away the DropCode, leave any Space or chat, and exit this application immediately.**
> - **100% Text-Based — No Links, Photos, or Videos:** DropNote is strictly text-only. **Sharing links/URLs, photos, videos, audio, or files is not allowed anywhere on the platform**, alongside zero tolerance for harassment, threats, sexual solicitation, or spam.
> - **How Verification & Spaces Work:** Senders and Space Hosts confirm `18+` consent before signing up and verify once via Email OTP and an optional on-device Passkey (no phone numbers, selfies, or passwords required); your identity is **never shown** to other users. Recipients can read a note and send up to **3 plain-text replies** anonymously without an account. When you **Join a Space**, other members currently checked into that same Space can see your randomly generated alias and short text caption until you leave.
> - **48-Hour Chats vs. 6-Month Safety Retention:** Ephemeral chats disappear from your screen after **48 hours** (unless both sides choose *Keep*), and live Space presence ends immediately when you leave. To investigate abuse reports, enforce bans, and comply with applicable EU, Swiss, US, Turkish, Middle Eastern, Asian, and local safety laws, encrypted safety records are retained in an isolated compliance vault for **6 months**, then permanently deleted. We **never sell** your data or use your private notes for targeted ads.

---

## 2. `Consent Gate` Component & Session-Persisted Acceptance

The **`Consent Gate` component** protects **First Drop**, **First Scan**, **Joining a `Space` (`/spaces`)**, and **Entering a Digital Event Area (`/join/:poolId`)**, ensuring users accept the Privacy Policy before entering or appearing to other members.

### Links Displayed Directly Above the Checkbox
- `Read Full Privacy Policy` → loads `Privacy-Policy-Long.md`
- `Read Full Terms of Use` → loads `Terms-of-Use.md`

### Single Mandatory Consent Checkbox
```text
[ ] I confirm I am 18 or older, have read the Full Privacy Policy and Terms of Use, and agree to them.
```

### Quick-Exit Action (Visible Alongside Consent)
- Secondary link/button: **`I am under 18 / Do not agree — Leave Now`** → Immediately closes the flow, clears session/local tokens, and instructs the user to discard the DropCode.

### Session Persistence & One-Time Acceptance Rules
1. **Persisted in Session & Storage:** Once ticked for `consent_version = "2026-11-v1"`, consent state is **persisted immediately in the active session** (`sessionStorage` / session state) alongside durable client storage (`localStorage`) and a server receipt (`consent_acceptances`). **Do not re-prompt** during the session or on future drops, scans, Space joins, or event entries.
2. **Material Update Re-Prompt Only:** The `Consent Gate` reappears **only** if `terms_version` or `privacy_version` increments due to a material legal update, or if the user clears storage / triggers Under-18 Exit.
3. **Space / Digital Event Visibility Micro-Badge (After First Consent):** On subsequent Space or event joins while session consent is active, show a compact 1-line reminder above the Join button: *"Checking into **[Space Name]** shows your generated alias & text caption to members inside this Space until you leave."*
4. **Always-Accessible Chat `Help` / `Report` Menu:** Every chat and Space interface provides a **`Help` / `Report`** menu (`Do you need help?`) with **`Drop the chat`**, **`Report user`**, **`Leave`**, **`Call Help`**, and an **Under-18 Immediate Exit** disclaimer warning minors to leave and exit the app immediately.
