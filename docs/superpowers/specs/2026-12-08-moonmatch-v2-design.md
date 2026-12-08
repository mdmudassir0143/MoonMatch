# Moonmatch v2 — Tinder-faithful redesign

**Status:** approved by the user on 2026-12-08 (after browser mockups).
**Mockups:** `docs/superpowers/specs/2026-12-08-moonmatch-v2-mockups.html` (open in a browser) — binding for layout, copy and icons.
**Builds on:** `2026-12-08-moonmatch-design.md` (v1). Everything in v1 still holds unless changed here.

## Why
On-device testing of v1 showed: the Match screen vanished before the user could open Solscan or chat; the swipe-to-confirm wait had no feedback; the token detail offered Pass/Like/Talk on tokens already matched; chat was reachable without a match; the look was generic. The user wants the app to feel like Tinder — same mechanics and vocabulary, translated to crypto — and visually distinctive ("no AI slop").

## Visual system (decided)
- **Palette "Cherry"** — flat colours, **no gradients anywhere**: ink `#0F0F11`, surface `#18181C`, surface-2 `#232329`, line `#2C2C33`, text `#F5F5F7`, muted `#8E8E98`, **brand `#FF3B5C`** (logo, Like, primary CTAs), up/green-flag `#3DDC97`, down/red-flag `#FF3B5C`, Crush/Verified `#7C8CFF`, Rewind/warning `#FFC145`. Each colour has exactly one meaning.
- **Type:** Bricolage Grotesque 800 for display (names, titles, numbers), Inter 400–700 for UI, JetBrains Mono for addresses/prices in receipts.
- **Icons:** Phosphor, **Bold** weight everywhere (`phosphor-react-native`); the Like heart button uses the Fill heart. No emoji in UI chrome (emoji allowed inside chat text).
- **Attribution:** "Data by" + official CoinGecko logo mark + "CoinGecko", linking to https://www.coingecko.com/en/api (CoinGecko brand guide). The README keeps the literal hackathon phrase "Data by Coingecko API".

## Vocabulary (dating nomenclature)
Pass · Like · **Crush** (Super Like) · Rewind · It's a Match · Message · **Break up** (sell on Real / unmatch on Practice) · **Admirers** (holders) · **Dates** (picks) · **Hall of Flames** (leaderboard) · **Top Picks** · **Trending crushes** · **Passport** (deck tabs: Fresh / AI / RWAs) · **Dealbreakers** (filters).
Relationship status since match: change ≥ 0 → **Still dating**; < 0 → **Situationship**; ≤ −30% → **Ghosted** (ghost icon).

## Screens (see mockups)
1. **Welcome** — logo, pitch "Swipe tokens. See the red flags. Match on-chain.", Connect with Seeker / Use another wallet, attribution.
2. **Tutorial** — 3 cards shown once after first sign-in (persisted): how to swipe; red vs green flags; Practice vs Real. Skip allowed.
3. **Deck** — header (brand + likes left), Passport tabs + filters button, card with Tinder photo pager (tap left/right halves: logo → chart → flags → admirers; segment bar on top), name + Verified seal, one-line bio (age · admirers · 24h change), max 3 chips (best green flag, worst red flag, liquidity), info button → profile. Action bar: Rewind (amber, small) · Pass (large) · Crush (small) · Like (large, brand fill). LIKE / NOPE / CRUSH stamps while dragging.
4. **Pending after a right swipe/Crush** — the card stays (tilted) under an overlay with a spinner and a 3-step checklist driven by real progress events: (a) Practice SOL topped up (devnet only, skipped if not needed) / Quote ready (mainnet), (b) Confirm in your wallet, (c) Making it official on-chain. Failure returns the card with the existing toasts.
5. **It's a Match** — full screen, stays until the user acts: "Send {symbol} a message" (opens chat), "Keep swiping", Solscan receipt link, Share (existing share card). Shows "You and {symbol} liked each other at {price}".
6. **Filters** — Dealbreakers as a bottom sheet from the deck (existing fields), primary button "Show tokens".
7. **Token profile — not matched** — header (avatar, name, seal, subtitle), price + 24h, 1H/1D/7D chart, prompts generated from data: "My red flags", "My green flags", "Smart money thinks I'm…", then "My top admirers" (holders) and "Recent dates" (trades). Bottom: Pass / Crush / Like only. **No chat.**
8. **Token profile — matched** — no swipe buttons. "Since you matched" card with status + % change, chart with a dashed marker at the match time, prompts, then **Message {symbol}** and **Break up** (Real: opens the sell picker → existing confirm sheet; Practice: confirm dialog → unmatch).
9. **Chat** — reachable only for matched tokens (UI hides it; Worker enforces). Header shows status + change; "You matched on {date} · Solscan ↗"; suggested chips; attribution under assistant messages.
10. **Top Picks tab** — 6 daily curated tokens (2-col grid) + "Trending crushes" list (most right-swiped by Moonmatch users in 24h).
11. **Matches tab** — "New matches" avatar row (matches without any chat yet), then "Messages" list (matched tokens, last chat line if any, status + % since match). Real mode: P&L header (existing). Deep links from Ghosted pushes keep working.
12. **Hall of Flames tab** — leaderboard with Practice/Real + deck filters, your row pinned/highlighted.
13. **You tab** — wallet, badges, Taste Score / hit rate / likes left, Mode switch (with existing one-time Real acknowledgement), Filters, Spending limits, Ghosted alerts toggle, Disconnect. Replaces the separate Settings entry points (settings screen stays as the "Spending limits" target).
Bottom nav (5 tabs, Phosphor Bold, brand colour when active): Deck (cards) · Top Picks (crown-simple) · Matches (chats-circle) · Hall of Flames (fire) · You (user-circle).

## Backend additions
- **Chat gating:** `POST /token/:mint/chat` → 403 `{error:'not_matched'}` unless the wallet has a non-sell, non-hidden swipe row for that mint (either network).
- **Unmatch (Practice):** `POST /matches/:mint/unmatch` (body `{network:'devnet'}`) sets `hidden = 1` on that wallet's devnet rows for the mint (migration 0005 adds `hidden INTEGER NOT NULL DEFAULT 0` to `swipes`). Hidden rows are excluded from /matches, Taste Score/leaderboard, chat gating, ghost alerts. The on-chain like is unchanged (it is history); allowance counts unaffected. Mainnet "Break up" is a sell (existing flow) — no hide.
- **Top Picks:** `GET /picks` → `{ picks: TokenCard[], refreshesAt: number }` — 6 cards chosen once per UTC day (cached in the D1 cache until next 00:00 UTC) from the first pages of Fresh + AI + RWA decks: exclude any card with a red-tone flag, rank by `gtScore` desc then liquidity desc, at most 3 from one deck. Uses the existing deck builder (respecting the 50-query budget via the cache session).
- **Trending crushes:** `GET /trending?network=` → `{ rows: { mint, symbol, imageUrl, likes24h }[] }` — top 10 mints by count of non-sell, non-hidden swipes in the last 24h, cached 5 min.
- All new routes behind `requireAuth`.

## App changes
- **Swipe progress events:** `useSwipeActions` / `useSwap` report progress (`'topping_up' | 'quote' | 'awaiting_signature' | 'confirming'`) through a small store the deck overlay subscribes to; final outcome unchanged.
- **Match overlay → persistent Match screen** (no auto-dismiss).
- **Matched lookup:** a `matchesStore` (loaded from `/matches` for the current network, refreshed after each recorded match/unmatch/sell) answers `isMatched(mint)` + match info (entry price, time, signature, network) for the profile, chat gating and the deck.
- **Profile prompts** are generated client-side from existing data (flags, smartMoney, holders) by a pure function with tests.

## Non-goals
No paid features (Boost, Gold), no profile photos of the user, no light theme, no message-before-match.

## Builder notes
- Keep every v1 behaviour and test passing; restyle rather than rewrite logic (SwipeDeck gesture/commit guard, swap/confirm sheet, pending queue, push).
- Fonts via `@expo-google-fonts/bricolage-grotesque`, `@expo-google-fonts/inter`, `@expo-google-fonts/jetbrains-mono` with `useFonts` gating the splash. Icons via `phosphor-react-native` (needs `react-native-svg`, already installed).
- New native modules are not expected; if one is added, a dev-client rebuild is required (note it in the report).
