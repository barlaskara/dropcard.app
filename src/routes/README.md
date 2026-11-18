# Routes & Navigation Map

Matchbox uses **TanStack Start file-based routing**. Every `.tsx` file in `src/routes/` maps directly to a URL path, wrapped by `src/routes/__root.tsx`.
`src/routeTree.gen.ts` is auto-generated during `npm run dev` / `npm run build` — **never edit it by hand**.

## Primary App Tabs (`BottomNav`)

| Route File | URL | Purpose |
| --- | --- | --- |
| `index.tsx` | `/` | **Drop a Spark**: Paper Slip DrawCode default (3–5× consensus) + Quick QR / Link secondary tab |
| `radar.tsx` | `/radar` | **Radar**: Real backend peer presence (`Swipe` / `Grid`), blind mutual Hi, and inline presence editor |
| `scan.tsx` | `/scan` | **Scan**: Universal live scanner & photo upload for both Paper DrawCodes and Matchbox QR codes |
| `chats.tsx` | `/chats` | **Chats**: Contacts, active conversations, Pending Sparks (waiting to join), and Radar matches |
| `profile.tsx` | `/profile` | **Profile**: Handle, Avatar Studio, Personal Contact QR (`/n/$shortId`), counters, device link, settings, optional recovery & cloud sync |

## Secondary & Space Flows

| Route File | URL | Purpose |
| --- | --- | --- |
| `spaces.tsx` | `/spaces` | **Spaces & Host Mode**: Join by code/pool list, or create & print QR posters for cafés/events |
| `join.$poolId.tsx` | `/join/:poolId` | **Visitor Check-In**: Landing screen when scanning a Host Mode venue/festival/event QR poster |
| `chat.$chatId.tsx` | `/chat/:chatId` | **Conversation**: Realtime Spark/contact/Radar chat, Keep-permanently, SafetySheet, and Host coupon |
| `n.$shortId.tsx` | `/n/:shortId` | **QR Note / Contact Card**: Claim a Quick QR Spark or send a contact request from a personal QR |
| `pair.index.tsx` / `pair.$code.tsx` | `/pair`, `/pair/:code` | **Device Pairing**: Link another device to share identity, chats & contacts |
| `settings.tsx` | `/settings` | **Settings**: Interactive 7-theme picker, blocked/reported manager, privacy architecture |
| `auth.tsx` | `/auth` | **Optional Cloud Auth**: Sign in or sign up to sync chats & profile across devices |
| `debug.tsx` | `/debug` | **Vision Diagnostics**: DrawCode marker detector tuning & live pipeline benchmark |

## Conventions

- Dynamic segments use bare `$` prefix (`$poolId`, `$chatId`, `$shortId`).
- Use `__root.tsx` for providers (`MatchboxProvider`, `OnboardingGate`, `BottomNav`, `ThemeToggle`); use `<AppShell>` inside routes for the sticky `<TopBar>` + `<main>` landmark.
