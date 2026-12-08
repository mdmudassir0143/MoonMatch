# Moonmatch: design

*Working name. Date: 2026-12-08. Target: Superteam Earn "Long Tail: Seeker Mobile Apps with Coingecko Data" track. Submission deadline: **2026-12-15, 23:59 UTC** (per the official Builder Kit). Winners announced 2026-12-22.*

## 1. Intent

A Tinder-style app for discovering tokens on the Seeker phone (and any Android phone).
Each card is a real token: a newly created or trending Solana token, an AI token, or a tokenized stock/RWA. Its "dating profile" is built from CoinGecko data: pool age, liquidity, holders, a price sparkline, and plain-language red and green flags from CoinGecko's security, holder and top-trader data.
Swipe left to pass (no signature). Swipe right to "like", which is one wallet approval: on a Seeker, a double-press of the side button.
After a match you can **talk to the token**: an AI persona that answers only from the token's live data, including its red flags.

**Why:** buying long-tail tokens today means hunting addresses in Telegram, pasting them into scanners, then swapping somewhere else. Moonmatch turns discovery, a safety check and the buy into one fun gesture, and keeps a verifiable on-chain record of how good your picks were (your Taste Score).

**What judges must see:**
- A real native phone app, not a wrapped website.
- CoinGecko data driving every card.
- A working Seeker Connect / Mobile Wallet Adapter (MWA) connect-and-sign flow when they install the APK.
- Meaningful use of Solana: here, a custom on-chain program plus real swaps.

## 2. Goals, non-goals, anti-goals

**Goals (all in scope)**
1. Seeker Connect + Sign In With Solana (SIWS) login in a single wallet prompt; MWA fallback on non-Seeker phones.
2. A network toggle: **Devnet (Practice)**, the default, and **Mainnet (Real)**.
3. A swipe deck of real tokens with flag-rich cards. Swipe up = Super Like.
4. **Passport:** switch between three decks:
   - **Solana Fresh** (new + trending pools)
   - **AI Tokens** (onchain AI category)
   - **Stocks & RWAs** (tokenized stocks, ETFs, gold on Solana)
5. Left swipe = pass, no signature. Right/up swipe = signed action:
   - Devnet: a `like` instruction on **our own Anchor program**, which records the like in an on-chain account.
   - Mainnet: a real Jupiter swap from SOL into the token, within the user's spending limits.
6. Dealbreakers (filters): min liquidity, max top-10-holder %, hide mint/freeze authority, hide honeypots, min pool age.
7. Token detail sheet: big chart, all flags, top holders, recent trades, smart-money verdict.
8. **Talk to the token:** a per-token AI chat grounded in live CoinGecko data.
9. A Matches screen: every like with its entry price, current price, % change; on mainnet also holdings and PnL, plus a one-tap sell.
10. Taste Score + leaderboard per network, computed from verified on-chain records.
11. **"Ghosted 👻" push alerts** when a liked token dumps or loses liquidity.
12. **Seeker perks:**
    - a "Verified Seeker ✓" badge for Seeker Genesis Token holders
    - **SKR perks** for SKR holders: extra daily right swipes + profile flair
13. Shareable match/breakup cards (image).
14. Shake to undo the last **left** swipe.
15. User-configurable mainnet spending limits (§5.7).
16. CoinGecko attribution wherever its data appears: "Data by Coingecko API" with the logo.
17. No API keys in the APK. All CoinGecko/LLM calls go through our backend.

**Non-goals**
- Double Date, Nearby, Taste Twins, LazorKit session keys, iOS (MWA is Android-only). Candidates for the "what's next" slide.

**Anti-goals (would be failures even if they "work")**
- Faking anything. Mainnet-only features are labeled **"Mainnet only"** in Practice mode, never simulated.
- A wallet flow that breaks for a judge using the Fake Wallet with no funds. Devnet Practice must always sign successfully (§5.3 faucet).
- Custodial shortcuts: the backend never holds user funds or user keys.
- A leaked API key in the APK or the repo.
- A reskinned template or reskinned Builder Kit recipe.
- The AI chat inventing numbers or giving "buy now" advice.

## 3. Constraints

- **Hackathon rules:**
  - Scaffold from an official Solana Mobile template (`npx solana-mobile@latest create`). Native app (Expo/React Native allowed).
  - Connect and sign through MWA or Seeker Connect. Devnet or mainnet allowed.
  - Public GitHub repo, APK linked in the README (GitHub release).
  - Demo video of 3 minutes or less.
  - README with setup steps, `.env.example`, a "How CoinGecko API is used" section, a "How Solana Mobile is used" section and 2–4 screenshots.
- **Local machine:** macOS with Node 22. **No Java or Android SDK installed.** APKs are built with **Expo EAS Build**. MWA is a native module, so Expo Go won't work: development uses an **EAS development build** on the user's Android phone. The Anchor toolchain (Rust, Solana CLI, Anchor) needs installing for the program.
- **Test device:** the user's Android phone, with an MWA wallet (Phantom/Solflare, plus the Solana Mobile Fake Wallet APK to test the judge path).
- **CoinGecko:** the user has an Analyst-plan key (valid until 2026-12-31). Base URL `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. Solana network id `solana`.
- **Secrets** live only in gitignored files (`worker/.dev.vars`, Cloudflare secrets). `.env.example` files hold placeholders.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Expo/React Native (`expo-kit-minimal`, ships Seeker Connect) + Cloudflare Worker backend | TypeScript throughout; EAS builds without local Android tooling; official template as required. |
| C | Native Kotlin (Jetpack Compose) | Best performance, but needs a local Android toolchain and has fewer swipe/animation libraries. Rejected. |

**Like-recording approach:** the custom **Anchor program** (originally option B) is chosen over Memo transactions. Likes become real program state, which is the stronger Solana integration.

**Signing approach** (decided by the user): sign only on right/up swipe, one MWA/Seeker approval each. Batch signing and LazorKit session keys were considered and not chosen.

## 5. Design

### 5.1 Architecture

```
Android app (Expo, RN)                      Cloudflare Worker (TS) + D1 + KV           External
──────────────────────                      ─────────────────────────────────          ────────
Seeker Connect / MWA ── SIWS ─────────────▶ /auth/nonce, /auth/verify → JWT
Deck (Passport) ─────── GET /deck ────────▶ CoinGecko proxy + cache ─────────────────▶ CoinGecko Pro API
Detail / chart ──────── GET /token/:mint/*▶
Talk to the token ───── POST /token/:mint/chat (stream) ─▶ LLM, grounded in token data ▶ Cloudflare Workers AI
Right swipe (devnet) ── build `like` ix (Anchor client) → MWA signAndSend ─────────────▶ Devnet + Moonmatch program
                     └─ POST /swipes {sig} ▶ verify tx + program account, record entry price
Right swipe (mainnet) ─ POST /swap/build ─▶ Jupiter quote+swap → unsigned tx ────────▶ Jupiter API
                     └─ MWA signAndSend → POST /swipes {sig} ▶ verify swap on mainnet
Sell (mainnet) ──────── POST /swap/build {side: sell} ─▶ same path
Matches / Leaderboard ◀ GET /matches, /leaderboard ◀ D1 + program accounts + CoinGecko prices
Push ◀──────────────── Cron trigger (every 2 min) → Expo Push API
Perks ◀─────────────── GET /me (SGT + SKR balance check on mainnet RPC)
```

### 5.2 Login (SIWS through Seeker Connect)
**What Seeker Connect is:** per the Solana Mobile docs, a dApp-side SDK built **on top of MWA**, a UX layer rather than a separate protocol. It connects straight to a certified device's own wallet (Seeker's Seed Vault wallet) through MWA's endpoint-specific URI (Android App Link), instead of the generic wallet chooser. RN package: `@solana-mobile/seeker-connect-react-native`. It ships in `expo-kit-minimal`. Signing still uses MWA APIs, so there is one code path. On non-Seeker phones, use the template's standard MWA connect. (Builder: confirm how the template exposes both paths during setup.)

1. The app calls `GET /auth/nonce` to get a nonce.
2. Connect via Seeker Connect / MWA, passing a SIWS `sign_in_payload` to `authorize` (domain, nonce, statement "Sign in to Moonmatch", issuedAt). One prompt connects and signs in.
3. `POST /auth/verify` with the `sign_in_result`. The Worker verifies the ed25519 signature and nonce, then returns a JWT (HMAC, 7 days) for that wallet. Every other endpoint needs it, which also protects the CoinGecko/LLM proxy from abuse.
   *Fallback (my call):* if the wallet returns no `sign_in_result`, fall back to `authorize` followed by `signMessages` on the same SIWS message: two prompts, same verification. Test with Seeker's wallet, Phantom, Solflare and the Fake Wallet.
4. Cache the MWA `auth_token` for silent reauthorization.
5. The same wallet address is used on both networks. The MWA `chain` is set per network (`solana:devnet` / `solana:mainnet`).

### 5.3 Network modes
- A header toggle switches **Practice (Devnet)** and **Real (Mainnet)**. Practice is the default on first launch, with a one-line explainer.
- **Cards are always real mainnet data** from CoinGecko, in both modes.
- **Practice right swipe:** calls the Moonmatch program's `like` instruction (§5.4) on devnet, signed and sent through MWA.
- **Devnet SOL for fees and rent:** on first switch to Practice, the app checks the balance. If it's below 0.02 SOL, it calls `POST /faucet`. The Worker sends 0.05 devnet SOL from its own funded devnet keypair, at most once per wallet per day. A judge's empty Fake Wallet works with zero setup.
- **Real right swipe:** see §5.7.
- **Practice mode labels:** mainnet-only UI (sell buttons, real holdings, PnL, buy confirm sheet) shows a "Mainnet only" tag instead of fake data.

### 5.4 Moonmatch on-chain program (Anchor, devnet)
- **Accounts:**
  - `Profile` PDA, seeds `["profile", user]`: `user`, `likes: u32`, `supers: u32`, `created_at: i64`, `bump`.
  - `Like` PDA, seeds `["like", user, mint]`: `user`, `mint`, `kind: u8 (0 like, 1 super)`, `slot: u64`, `timestamp: i64`, `bump`. One per user per token, so the same token can't be liked twice.
- **Instructions:**
  - `init_profile`, which the app bundles into the first like's transaction when the profile doesn't exist yet
  - `like(kind)` with accounts `mint` (unchecked pubkey of the token) and `profile`. It creates the `Like` PDA and increments the counters.
  - `upgrade_to_super`, which turns an existing like into a super like
- **Events:** emit `Liked { user, mint, kind, timestamp }` so the backend can index from logs.
- **Rent:** about 0.0015 devnet SOL per `Like` account, covered by the faucet.
- **Entry price stays off-chain** in the backend, taken from the Worker's own CoinGecko lookup at record time. A client-supplied price on-chain couldn't be trusted without an oracle.
- **Mainnet:** the program is deployed to devnet only. On mainnet, the Jupiter swap itself is the like record. (Deploying the program to mainnet costs real SOL. It's a possible later extension, not part of this design.)
- **Tests:** Anchor TypeScript tests for every instruction, including the duplicate-like rejection.

### 5.5 Decks: Passport and cards
**Passport decks** (tabs at the top of the deck):
| Deck | Source endpoints | Notes |
|---|---|---|
| **Solana Fresh** (default) | `/onchain/networks/solana/new_pools` + `/trending_pools` (`include=base_token`) | Mixed about 50/50, deduped by base token, excluding SOL/USDC/USDT base tokens |
| **AI Tokens** | `/onchain/categories` → the AI-agent category id; `/onchain/categories/{id}/pools` filtered to network `solana` | Builder picks the exact category id from the categories list |
| **Stocks & RWAs** | `/rwa/markets` (RWA list with market data) + `/rwa/{id}` for each asset's Solana tokens (xStocks, Ondo, etc.) | The card shows **price vs. the reference asset** (premium/discount %) and issuer. For issuer-controlled tokens, mint/freeze authority is shown as "Issuer controls", not 🚩, following the Builder Kit's screener logic |

- **Enrichment for each card:** `GET /onchain/networks/solana/tokens/{mint}/info`, giving:
  - `gt_score`
  - `holders` (count + `distribution_percentage`)
  - `mint_authority`, `freeze_authority`, `is_honeypot`
  - `launchpad_details`
  - image, description

  The Worker caches each token for 5 min and the deck for 60s (KV). `/deck` returns 20 enriched cards per page.
- **Sparkline:** `/onchain/networks/solana/pools/{pool}/ohlcv/hour?limit=24`, fetched lazily for the top card, cached 5 min.
- **Card layout** (top to bottom):
  - image
  - `$SYMBOL` · name
  - "Born 3h ago" (pool age)
  - price + 24h %
  - sparkline
  - liquidity · holders
  - up to 3 flags
  - "Data by Coingecko API"
- **Flags** (computed in the Worker so the rules are unit-testable):
  - 🚩 "Dev can still mint" (`mint_authority` ≠ no; RWAs show "Issuer controls" instead)
  - 🚩 "Can freeze your tokens" (`freeze_authority` ≠ no; same RWA exception)
  - 🚩 "Top 10 wallets hold X%" (> 50%, **excluding the liquidity-pool wallet**, as in the Builder Kit screener)
  - 🚩 "Dev still holds X%" (when present)
  - 🚩 "Possible honeypot"
  - 🚩 "Liquidity under $10k"
  - ✅ "No mint authority", ✅ "Healthy holder spread", ✅ "GT Score 70+"
  - ⏳ "Still on bonding curve"
  - 🧠 Smart money (detail sheet only, computed lazily, cached 10 min):
    - the token's top traders (Onchain Trades: top traders), dropping bots and market makers, keeping profitable traders
    - checks whether those traders still hold
    - verdict: "Smart money still in" / "split" / "exited"
- **Dealbreakers:** saved locally, sent as `/deck` query parameters. Defaults: liquidity ≥ $10k, hide honeypots.
- **Detail sheet** (tap a card):
  - big chart with timeframe switch
  - full flag list
  - top holders (`/tokens/{mint}/top_holders?holders=10`)
  - recent trades (`/tokens/{mint}/trades`)
  - smart-money verdict
  - "Talk to me 💬" button

### 5.6 Swipe interactions
- **Gestures:** right = like, left = pass, up = super like, with buttons for each. Reanimated + Gesture Handler, haptics on each swipe.
- **Right/up swipe:**
  1. The card shows "Signing…" and the wallet sheet opens.
  2. **Success:** an "It's a Match! 💘" overlay with a Solscan link (correct cluster), then the next card.
  3. **Rejection:** the card springs back to the top of the deck.
- **Shake to undo:** brings back the last left-swiped card (accelerometer via `expo-sensors`). Right swipes are on-chain and can't be undone.
- The next 3 cards and their sparklines are pre-fetched.
- **Daily right-swipe allowance** (enforced by the Worker):
  - 50 base
  - +25 for SKR holders
  - +10 for Verified Seekers

  Left swipes are unlimited.

### 5.7 Mainnet buying and selling
- **Buy:**
  - `POST /swap/build {mint, usdAmount, kind}`. The Worker:
    1. checks the user's limits
    2. converts USD to SOL lamports using CoinGecko's SOL price
    3. requests a Jupiter quote + swap transaction with the user as signer and the user's slippage setting
    4. returns the unsigned versioned transaction + quote (expected out, price impact)
  - **The confirm sheet appears before every mainnet buy.** It shows amount, expected tokens, price impact and slippage, then the user signs and sends through MWA.
- **Sell** (from Matches or a Ghosted alert): `POST /swap/build {mint, side: "sell", percent}` → the same confirm-and-sign path.
- **Unroutable tokens:** if Jupiter can't route, the card shows "Not tradable yet" and right swipe is disabled for it on mainnet.
- **Spending limits** (the user chose "user-configurable"):
  | Setting | Default | User can set up to |
  |---|---|---|
  | Buy amount presets | $1 / $5 / $10 | any preset up to **$50** per buy |
  | Super Like multiplier | 3× | 3× (the per-buy cap still applies; a super like can't exceed $50 total) |
  | Daily mainnet spend cap | $100 | **$500** |
  | Max slippage | 5% | 1–10% |
  | Confirm sheet | every buy | always on |
  The Worker enforces the caps by summing the day's verified mainnet buys in D1. The app enforces them too, for instant feedback. A buy that exceeds the limits is refused with a clear message.

### 5.8 Talk to the token
- **Where:** a "Talk to me 💬" button on the detail sheet and on each Matches row.
- **Endpoint:** `POST /token/:mint/chat {messages}` streams a reply. The Worker:
  - builds a **data pack** for the token: price, 24h/7d change, liquidity, pool age, holders, top-10 %, flags, smart-money verdict, recent trade stats; for RWAs, the reference price and premium
  - calls the LLM with a system prompt setting the persona: *"You are $SYMBOL, speaking in first person, playful and honest"*
- **Hard rules in the prompt:**
  - use only numbers from the data pack
  - always disclose your red flags when asked about safety or buying
  - never tell the user to buy; say "not financial advice" when relevant
  - say "I don't know" if the data pack lacks something
- **Model:** Cloudflare Workers AI through the Worker's `AI` binding (free tier, 10,000 neurons/day, no API key). Model set by the `CHAT_MODEL` var, default `@cf/meta/llama-3.3-70b-instruct-fp8-fast`; `@cf/google/gemma-4-26b-a4b-it` is a cheaper fallback. (Changed 2026-12-08 at the user's request: no Anthropic key, wants it free.)
- **Limits:** 30 messages per wallet per day; data pack cached 2 min.
- **UI:** a chat screen with the token's image as avatar, suggested questions ("Why are you pumping?", "Who holds you?", "Any red flags?"), and "Data by Coingecko API" under the data-driven replies.

### 5.9 Matches, Taste Score, leaderboard
- **Recording:** after a successful send, the app posts `POST /swipes {signature, network}`. The Worker:
  - fetches the transaction from that network's RPC
  - checks the signer is the JWT wallet and the tx succeeded
  - checks (devnet) a Moonmatch `like` instruction for that mint, or (mainnet) a swap whose output mint matches
  - stores `{wallet, network, mint, deck, kind, blockTime, entryPriceUsd, usdAmount}` in D1, with the entry price from the Worker's own CoinGecko lookup
- **Matches screen:**
  - A list per network: token, entry price, current price (batched `/onchain/simple/networks/solana/token_price/{mints}`), % since swipe, a "Talk to me" button, and a Solscan link.
  - Mainnet adds real holdings and PnL from CoinGecko's Onchain Wallets endpoints, plus a Sell button.
- **Taste Score** (my call):
  - Each pick's return = current price ÷ entry price − 1, capped at ±500%. Super likes count double.
  - Score = average return, shown with hit rate.
  - Minimum 5 picks to appear on the leaderboard.
- **Leaderboard:** top 50 per network and per deck, with Verified Seeker ✓ and SKR flair. Each entry links to its on-chain proof.

### 5.10 Ghosted alerts (push)
- The app registers an Expo push token at `POST /push/register` (Android FCM via Expo; the builder sets up FCM credentials in EAS).
- A Cron trigger runs every 2 minutes and, for every liked token with active watchers, compares against the last snapshot. It sends a push on either:
  - price −30% since the like, or −20% within 1 hour
  - liquidity −50% within 1 hour (likely rug)
- **Push text:** "👻 $SYMBOL ghosted you: −34% in the last hour."
  - The deep link opens Matches at that token, on mainnet with the Sell sheet ready.
  - At most one alert per token per user per 6 hours.
- Users can turn alerts off in Settings.

### 5.11 Seeker perks
- `GET /me` returns badges computed from the mainnet RPC (cached 1h):
  - **Verified Seeker ✓:** the wallet holds a Seeker Genesis Token
  - **SKR holder:** SKR balance ≥ the threshold (my call: 100 SKR)
- The builder verifies the official SGT collection/mint and the SKR mint address from Solana Mobile docs.
- These perks work in both network modes, because they only read mainnet balances.

### 5.12 Share cards
- From a match or a sale, generate a shareable image (`react-native-view-shot` + the Android share sheet), showing the token, entry and exit/current %, Taste Score, and a "Data by Coingecko API" footer.
- Variants: "It's a Match 💘", "Still dating, +34%", "We broke up 💔 (−12%)".

### 5.13 Backend (Cloudflare Worker)
- **Stack:** Workers + D1 (SQLite) + KV + a Cron trigger, written in TypeScript. Secrets:
  - `COINGECKO_API_KEY`
  - `JWT_SECRET`
  - `DEVNET_FAUCET_SECRET_KEY`
  - RPC URLs (devnet/mainnet)
  - Jupiter config
- **Endpoints:**
  - `GET /auth/nonce`, `POST /auth/verify`, `GET /me`
  - `GET /deck?deck&cursor&filters`
  - `GET /token/:mint`, `/token/:mint/chart`, `/token/:mint/holders`, `/token/:mint/trades`, `/token/:mint/smart-money`
  - `POST /token/:mint/chat`
  - `POST /faucet`
  - `POST /swap/build`
  - `POST /swipes`
  - `GET /matches?network`
  - `GET /leaderboard?network&deck`
  - `POST /push/register`
  - `PUT /settings` (limits, alerts)
- All CoinGecko responses are cached. On CoinGecko errors, the Worker serves stale cache.

### 5.14 App structure and look
- **Screens:**
  - Onboarding/Connect
  - Deck (home, with Passport tabs)
  - Token detail (sheet)
  - Chat
  - Matches
  - Leaderboard
  - Profile (badges, Taste Score, share)
  - Settings (network, buy presets, limits, slippage, dealbreakers, alerts, disconnect)
- **Visual style:** a playful dating-app feel (bold gradients, rounded cards, big emoji flags) in a dark theme. The Seeker Connect button is the primary call to action on onboarding.

### 5.15 Repository layout
```
/app            Expo app (from expo-kit-minimal)
/worker         Cloudflare Worker
/program        Anchor workspace (Moonmatch program + tests)
/docs           specs, plans, screenshots
README.md       submission README (required sections)
.env.example    placeholders for app, worker, program (no real keys)
```
The repo must be public on GitHub. Put `.env`, `.dev.vars` and keypairs in `.gitignore` from the first commit.

## 6. Demo story (3 min)
1. Hook: "Finding new tokens is a mess of Telegram links and scanners. What if it felt like Tinder, with the red flags visible?"
2. Seeker Connect + sign-in in one prompt.
3. Practice mode: swipe cards, read the flags, left-swipe a 🚩, right-swipe a ✅, double-press, "It's a Match!" with the devnet transaction on our program.
4. Talk to the token: "Any red flags?" and it honestly admits its top-10 concentration.
5. Passport → Stocks & RWAs: a tokenized NVIDIA card with its premium vs. the real stock.
6. Mainnet: a real $1 buy through Jupiter with the confirm sheet.
7. A Ghosted 👻 push arrives, one-tap sell.
8. Matches + Taste Score + leaderboard with on-chain proof, SKR / Verified Seeker badges. Close with "what's next".

## 7. Reference material
- Long Tail Builder Kit: https://faint-thicket-5vqq.here.now/ (source: https://github.com/cg-growth/content/tree/main/hackathon-kits/long-tail-builder-kit). There's no mobile recipe. The Trading Screener recipe's security and smart-money logic is the closest reference. **Learn from it, don't reskin it.**
- AI tooling (optional): CoinGecko Agent Skill + MCP + Docs MCP; Solana dev skill + Solana MCP.

## 8. Decided vs. left to the builder

**Decided by the user:**
- approach A (Expo + Worker)
- sign only on right/up swipe
- both networks selectable, devnet = Practice
- nothing faked, mainnet-only features labeled
- full scope: no time-based cuts
- extras: Passport, Talk to the token, SKR perks (and not Taste Twins)
- user-configurable spending limits

**My calls (open to change):**
- name "Moonmatch"
- Practice as default
- Anchor program over Memo
- program on devnet only
- limit defaults and caps (§5.7)
- Super Like = 3×
- daily swipe allowances
- SKR threshold of 100
- Taste Score formula
- Ghosted alert thresholds
- faucet amounts
- Cloudflare as host
- Cloudflare Workers AI as the LLM (free tier)

**Left to the builder:**
- libraries inside Expo (gestures, charts, view-shot)
- D1 schema details
- cache TTL tuning
- current Jupiter API endpoint and whether it needs a key
- the exact AI category id
- final flag thresholds after looking at real data
- SGT/SKR mint verification
- the visual design system
