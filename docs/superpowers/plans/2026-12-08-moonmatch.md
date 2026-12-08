# Moonmatch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Moonmatch, a Tinder-style token discovery app for Seeker/Android. CoinGecko data drives the cards, and a right swipe is either a devnet like on our Anchor program or a mainnet Jupiter buy.

**Architecture:** An npm-workspaces monorepo with four parts:
- `shared/`: types, constants and pure validation used by both app and worker
- `program/`: Anchor program on devnet that stores likes as PDAs
- `worker/`: Cloudflare Worker (Hono + D1 + KV + Cron). It proxies CoinGecko and Anthropic, verifies SIWS and swipes, builds Jupiter swaps and sends pushes.
- `app/`: Expo app scaffolded from the official `expo-kit-minimal` Solana Mobile template, using Seeker Connect / MWA for every signature

**Tech Stack:**
- TypeScript, Expo (Expo Router, Reanimated, Gesture Handler, expo-sensors, expo-notifications, react-native-view-shot)
- `@solana/web3.js`, `@solana-mobile/seeker-connect-react-native`, MWA
- Anchor (Rust)
- Cloudflare Workers + Hono + D1 + KV
- Vitest (`@cloudflare/vitest-pool-workers`), jest-expo + React Native Testing Library
- EAS Build

**Spec:** `docs/superpowers/specs/2026-12-08-moonmatch-design.md`

## Global Constraints

- Scaffold the app with `npx solana-mobile@latest create app --template expo-kit-minimal`. It must be a native app, with no web wrappers.
- Every signature goes through Seeker Connect / MWA. The backend never holds user funds or user keys.
- No API key in the APK or the repo. `COINGECKO_API_KEY`, `ANTHROPIC_API_KEY`, `JWT_SECRET`, `DEVNET_FAUCET_SECRET_KEY`, RPC URLs and Jupiter config live only in `worker/.dev.vars` (gitignored) and Cloudflare secrets. Commit `.env.example` / `.dev.vars.example` with placeholders.
- CoinGecko base URL `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`, network id `solana`.
- Attribution text, exactly: `Data by Coingecko API` with the CoinGecko logo, wherever CoinGecko data is shown (cards, detail, chat replies, matches, leaderboard, share cards).
- Never fake mainnet-only features. In Practice (devnet) mode they show a `Mainnet only` tag.
- Network values: `devnet` (label "Practice") and `mainnet` (label "Real"). Default `devnet`.
- Spending defaults: presets `[1, 5, 10]` USD, super multiplier `3`, daily cap `100` USD, slippage `500` bps. User maximums: `50` USD per buy (super included), daily cap `500` USD, slippage `100–1000` bps. The confirm sheet is always shown before a mainnet buy or sell.
- Daily right-swipe allowance: `50` base, `+25` SKR holder (≥ `100` SKR), `+10` Verified Seeker. Left swipes are unlimited.
- Chat limit: `30` messages per wallet per day.
- Faucet: if devnet balance < `0.02` SOL, send `0.05` SOL, at most once per wallet per 24h.
- Ghosted alert triggers: price ≤ −30% since like, price ≤ −20% within 1h, liquidity ≤ −50% within 1h. Cooldown 6h per token per user. Cron every 2 minutes.
- Taste Score: per-pick return = current/entry − 1, capped to [−5, +5] (±500%). Super likes weigh 2. Leaderboard minimum 5 picks. Top 50.
- Never commit `.env`, `.dev.vars`, `*.json` keypairs or `program/target/deploy/*-keypair.json`.

## Review Focus

1. **A wallet with 0 devnet SOL when the faucet fails** (worker faucet keypair drained or RPC down). Expected: a clear "Couldn't top up practice SOL, try again shortly" toast, the card springs back, no crash, nothing recorded. Test in Task 8 (worker returns `503 faucet_unavailable`) and Task 18 (app handles it).
2. **Brand-new tokens with missing CoinGecko fields** (`image_url` null, `holders` null, `gt_score` null, price null, no OHLCV). Expected: the card renders with `n/a` / a placeholder image, flags that need missing data are skipped, the card is not dropped. Tests in Task 5 and Task 17.
3. **The user rejects in the wallet, or the MWA session drops mid-swipe.** Expected: the card springs back to the top, no `/swipes` call, no error modal. Test in Task 18.
4. **Right-swiping a token already liked on devnet** (the `Like` PDA already exists, so the program rejects). Expected: "Already matched 💘" toast, the card advances, no error. Tests in Task 2 (program rejects) and Task 18 (app maps the error).
5. **The Jupiter transaction expires between the confirm sheet and signing** (blockhash expired / quote stale). Expected: the app rebuilds the swap once automatically and re-prompts. On a second failure it shows "Price moved, try again". Test in Task 19.

---

## File Structure

```
package.json                      npm workspaces: shared, worker, app (program is separate, Rust)
.gitignore
README.md                         submission README (Task 24)
shared/
  package.json, tsconfig.json
  src/index.ts                    re-exports
  src/types.ts                    Network, DeckId, Flag, TokenCard, DeckPage, Dealbreakers, SpendSettings, SwipeKind, MatchRow, LeaderRow, Me, ChatMessage
  src/constants.ts                DEFAULT_DEALBREAKERS, DEFAULT_SPEND, SPEND_LIMITS, ALLOWANCE, FAUCET, GHOST, TASTE, ATTRIBUTION_TEXT
  src/validation.ts               validateSpendSettings, clampSlippageBps
  src/idl/moonmatch.json          Anchor IDL (copied in Task 2)
  src/program.ts                  MOONMATCH_PROGRAM_ID, LIKE_SEED, PROFILE_SEED, decodeLikeAccount
  test/*.test.ts
program/                          Anchor workspace
  programs/moonmatch/src/lib.rs
  tests/moonmatch.ts
worker/
  wrangler.toml, package.json, vitest.config.ts, .dev.vars.example
  migrations/0001_init.sql
  src/index.ts                    Hono app, route mounting, scheduled() export
  src/env.ts                      Env bindings type
  src/auth/{siws.ts,jwt.ts,middleware.ts,routes.ts}
  src/coingecko/{client.ts,endpoints.ts,types.ts}
  src/deck/{flags.ts,filters.ts,sources.ts,rwa.ts,build.ts,routes.ts}
  src/token/{smartMoney.ts,routes.ts}
  src/chat/{dataPack.ts,prompt.ts,anthropic.ts,routes.ts}
  src/solana/{rpc.ts,faucet.ts,perks.ts,verifySwipe.ts}
  src/swap/{jupiter.ts,limits.ts,routes.ts}
  src/swipes/routes.ts
  src/matches/{taste.ts,routes.ts}
  src/push/{rules.ts,expo.ts,cron.ts,routes.ts}
  src/me/routes.ts
  test/**/*.test.ts, test/fixtures/*.json
app/                              from expo-kit-minimal, then:
  app/_layout.tsx, app/onboarding.tsx, app/(tabs)/{_layout,index,matches,leaderboard,profile}.tsx
  app/token/[mint].tsx, app/chat/[mint].tsx, app/settings.tsx
  src/api/client.ts
  src/state/store.ts
  src/wallet/{auth.ts,sign.ts}
  src/solana/likeTx.ts
  src/deck/{SwipeDeck.tsx,TokenCard.tsx,FlagChip.tsx,Sparkline.tsx,PassportTabs.tsx,MatchOverlay.tsx,useShakeUndo.ts,useSwipeActions.ts}
  src/swap/{ConfirmSheet.tsx,useSwap.ts}
  src/components/{Attribution.tsx,MainnetOnly.tsx,NetworkToggle.tsx,Toast.tsx}
  src/share/ShareCard.tsx
  src/push/register.ts
  src/theme.ts
  __tests__/**/*.test.ts(x)
```

---

## Phase 0: Repository

### Task 1: Monorepo + shared package

**Files:**
- Create: `package.json`, `.gitignore`, `shared/package.json`, `shared/tsconfig.json`, `shared/src/{index,types,constants,validation}.ts`, `shared/test/validation.test.ts`

**Interfaces:**
- Produces (`@moonmatch/shared`):
  - `type Network = 'devnet' | 'mainnet'`
  - `type DeckId = 'fresh' | 'ai' | 'rwa'`
  - `type SwipeKind = 'like' | 'super'`
  - `type FlagId = 'mint_authority' | 'freeze_authority' | 'issuer_controls' | 'top10_concentration' | 'dev_holding' | 'honeypot' | 'low_liquidity' | 'no_mint_authority' | 'healthy_spread' | 'gt_score_high' | 'bonding_curve'`
  - `interface Flag { id: FlagId; tone: 'red' | 'green' | 'info'; label: string }`
  - `interface TokenCard`, with fields:
    - `mint: string`, `poolAddress: string`, `deck: DeckId`
    - `symbol: string`, `name: string`, `imageUrl: string | null`
    - `priceUsd: number | null`, `change24hPct: number | null`
    - `liquidityUsd: number | null`, `holders: number | null`, `top10Pct: number | null`
    - `poolCreatedAt: string | null` (ISO), `gtScore: number | null`
    - `flags: Flag[]`
    - `rwa: { issuer: string; referencePriceUsd: number; premiumPct: number } | null`
  - `interface DeckPage { cards: TokenCard[]; nextCursor: string | null }`
  - `interface Dealbreakers { minLiquidityUsd: number; maxTop10Pct: number | null; hideMintAuthority: boolean; hideFreezeAuthority: boolean; hideHoneypots: boolean; minPoolAgeHours: number }`
  - `interface SpendSettings { presetsUsd: number[]; superMultiplier: number; dailyCapUsd: number; slippageBps: number }`
  - `interface MatchRow { mint: string; symbol: string; imageUrl: string | null; network: Network; deck: DeckId; kind: SwipeKind; signature: string; swipedAt: string; entryPriceUsd: number; currentPriceUsd: number | null; changePct: number | null; usdAmount: number | null }`
  - `interface LeaderRow { wallet: string; score: number; hitRate: number; picks: number; verifiedSeeker: boolean; skrHolder: boolean }`
  - `interface Me { wallet: string; verifiedSeeker: boolean; skrHolder: boolean; dailyAllowance: number; rightSwipesUsedToday: number; spend: SpendSettings; alertsEnabled: boolean }`
  - `interface ChatMessage { role: 'user' | 'assistant'; content: string }`
  - Constants:
    - `DEFAULT_DEALBREAKERS = { minLiquidityUsd: 10000, maxTop10Pct: null, hideMintAuthority: false, hideFreezeAuthority: false, hideHoneypots: true, minPoolAgeHours: 0 }`
    - `DEFAULT_SPEND = { presetsUsd: [1, 5, 10], superMultiplier: 3, dailyCapUsd: 100, slippageBps: 500 }`
    - `SPEND_LIMITS = { maxPerBuyUsd: 50, maxDailyCapUsd: 500, minSlippageBps: 100, maxSlippageBps: 1000 }`
    - `ALLOWANCE = { base: 50, skr: 25, seeker: 10, skrThreshold: 100 }`
    - `FAUCET = { minBalanceSol: 0.02, dropSol: 0.05, cooldownHours: 24 }`
    - `GHOST = { sinceLikePct: -30, oneHourPct: -20, liquidityOneHourPct: -50, cooldownHours: 6 }`
    - `TASTE = { capReturn: 5, superWeight: 2, minPicks: 5, leaderboardSize: 50 }`
    - `CHAT_DAILY_LIMIT = 30`
    - `ATTRIBUTION_TEXT = 'Data by Coingecko API'`
  - `validateSpendSettings(s: SpendSettings): { ok: true } | { ok: false; error: string }`
  - `buyUsd(preset: number, kind: SwipeKind, s: SpendSettings): number`, which returns `preset * (kind === 'super' ? s.superMultiplier : 1)`

- [ ] **Step 1:** Run `git init`. Create a root `package.json` with `"private": true, "workspaces": ["shared", "worker", "app"]`. Create a `.gitignore` covering `node_modules`, `.env*` except `*.example`, `.dev.vars`, `program/target`, `**/*-keypair.json`, `*.keypair.json`, `.expo`, `dist`, `*.apk`.
- [ ] **Step 2: Write failing tests** in `shared/test/validation.test.ts`:
  - `validateSpendSettings(DEFAULT_SPEND)` → `{ ok: true }`
  - presets `[1, 5, 60]` → not ok, error contains `50`
  - `superMultiplier: 3` with preset `20` → not ok (`20*3 > 50`)
  - `dailyCapUsd: 501` → not ok
  - `slippageBps: 50` → not ok; `slippageBps: 1001` → not ok
  - `buyUsd(5, 'super', DEFAULT_SPEND)` → `15`
- [ ] **Step 3:** Run `npm test -w shared`. Expected: FAIL (module not found).
- [ ] **Step 4:** Implement `types.ts`, `constants.ts` and `validation.ts` per the Interfaces above (Vitest as the test runner).
- [ ] **Step 5:** Run `npm test -w shared`. Expected: all PASS.
- [ ] **Step 6:** Commit: `git add -A && git commit -m "chore: monorepo + shared types and spend validation"`

---

## Phase 1: On-chain program

### Task 2: Moonmatch Anchor program (devnet)

**Files:**
- Create: `program/` (via `anchor init program --no-git`), `program/programs/moonmatch/src/lib.rs`, `program/tests/moonmatch.ts`
- Create: `shared/src/program.ts`, `shared/src/idl/moonmatch.json`, `shared/test/program.test.ts`

**Interfaces:**
- On-chain:
  - `Profile` PDA seeds `[b"profile", user]`: `{ user: Pubkey, likes: u32, supers: u32, created_at: i64, bump: u8 }`
  - `Like` PDA seeds `[b"like", user, mint]`: `{ user: Pubkey, mint: Pubkey, kind: u8, slot: u64, timestamp: i64, bump: u8 }`
  - Instructions:
    - `init_profile()`
    - `like(kind: u8)` with accounts `user (signer, mut)`, `mint (UncheckedAccount)`, `profile (mut)`, `like (init)`, `system_program`
    - `upgrade_to_super()` with accounts `user`, `mint`, `profile`, `like (mut)`
  - Errors: `InvalidKind`, `AlreadySuper`, `NotOwner`
  - Event: `Liked { user, mint, kind, timestamp }`
- Produces (shared):
  - `MOONMATCH_PROGRAM_ID: string`
  - `PROFILE_SEED = 'profile'`, `LIKE_SEED = 'like'`
  - `decodeLikeAccount(data: Uint8Array): { user: string; mint: string; kind: 0 | 1; slot: bigint; timestamp: bigint }`. Layout: 8-byte discriminator, then user (32), mint (32), kind (u8), slot (u64 LE), timestamp (i64 LE), bump (u8).

- [ ] **Step 1:** Install the toolchain (Rust via rustup, Solana CLI via the Anza installer, Anchor via `avm install latest`). Run `solana config set --url devnet`, `solana-keygen new` for a deploy wallet, `solana airdrop 2`. Verify with `anchor --version` and `solana balance`.
- [ ] **Step 2: Write failing tests** in `program/tests/moonmatch.ts`:
  - `init_profile` creates Profile with `likes == 0`
  - `like(0)` creates Like (`kind == 0`) and `profile.likes == 1`
  - `like(1)` on a second mint → `profile.supers == 1`
  - `like(0)` again on the same mint → throws (account already in use)
  - `like(2)` → throws `InvalidKind`
  - `upgrade_to_super` on a kind-0 like → `kind == 1`, `supers` +1
  - a second `upgrade_to_super` → throws `AlreadySuper`
  - the `Liked` event is emitted with the correct mint
- [ ] **Step 3:** Run `anchor test` (local validator). Expected: FAIL.
- [ ] **Step 4:** Implement `lib.rs`. `like` must handle a missing profile by being sent together with `init_profile` in the same transaction from the client (`init_profile` uses `init`; the client includes it only when the profile doesn't exist).
- [ ] **Step 5:** Run `anchor test`. Expected: all PASS.
- [ ] **Step 6:** Run `anchor keys sync`, `anchor build`, `anchor deploy --provider.cluster devnet`. Copy `target/idl/moonmatch.json` → `shared/src/idl/moonmatch.json` and set `MOONMATCH_PROGRAM_ID`. Verify with `solana program show <ID>`, which shows the deployed program on devnet.
- [ ] **Step 7: Write a failing test** in `shared/test/program.test.ts`: `decodeLikeAccount` on a hand-built buffer (zero discriminator, known user/mint pubkeys, kind 1, slot 123n, timestamp 1765000000n) returns those values. Run it, see it FAIL, implement, see it PASS.
- [ ] **Step 8:** Commit: `git add program shared && git commit -m "feat(program): Moonmatch like program on devnet + shared decoder"`

---

## Phase 2: Worker

### Task 3: Worker skeleton + CoinGecko client with caching

**Files:**
- Create: `worker/{wrangler.toml,package.json,vitest.config.ts,.dev.vars.example}`, `worker/migrations/0001_init.sql`, `worker/src/{index.ts,env.ts}`, `worker/src/coingecko/{client.ts,endpoints.ts,types.ts}`, `worker/test/coingecko.test.ts`

**Interfaces:**
- `interface Env { DB: D1Database; CACHE: KVNamespace; COINGECKO_API_KEY: string; ANTHROPIC_API_KEY: string; JWT_SECRET: string; DEVNET_FAUCET_SECRET_KEY: string; DEVNET_RPC_URL: string; MAINNET_RPC_URL: string; JUPITER_API_URL: string; JUPITER_API_KEY?: string; EXPO_ACCESS_TOKEN?: string }`
- `cgFetch<T>(env: Env, path: string, query: Record<string, string>, ttlSec: number): Promise<T>`. The KV key is `cg:${path}?${sortedQuery}`. It stores `{ at, body }`. If the cached entry is fresher than `ttlSec`, it returns that. Otherwise it fetches with header `x-cg-pro-api-key`. On a non-2xx response or network error, it returns the stale body if there is one, else throws `CoinGeckoError(status)`.
- `endpoints.ts`, typed wrappers:
  - `newPools(env, page)`
  - `trendingPools(env, page)`
  - `tokenInfo(env, mint)`
  - `topHolders(env, mint, n)`
  - `poolOhlcv(env, pool, timeframe, limit)`
  - `tokenTrades(env, mint)`
  - `topTraders(env, mint)`
  - `tokenPrices(env, mints[])` (batched)
  - `categories(env)`
  - `categoryPools(env, id, page)`
  - `rwaMarkets(env)`
  - `rwaById(env, id)`
  - `walletPnl(env, wallet)`
  - `solPriceUsd(env)`

  Exact paths come from the CoinGecko docs. The builder confirms each path with the Docs MCP or docs pages before writing it.
- D1 tables in `0001_init.sql`:
  - `users(wallet PK, created_at, alerts_enabled INT DEFAULT 1, spend_json TEXT)`
  - `nonces(nonce PK, created_at)`
  - `swipes(id PK, wallet, network, mint, deck, kind, signature UNIQUE, block_time, entry_price_usd, usd_amount, symbol, image_url)`
  - `faucet_drops(wallet, at)`
  - `push_tokens(wallet, token PK)`
  - `snapshots(mint, at, price_usd, liquidity_usd)`
  - `alerts_sent(wallet, mint, at)`
  - `chat_usage(wallet, day, count, PK(wallet, day))`

- [ ] **Step 1:** Scaffold with Hono. In `wrangler.toml`, set `compatibility_flags = ["nodejs_compat"]` and add D1 + KV bindings and `[triggers] crons = ["*/2 * * * *"]`. `GET /health` returns `{ ok: true }`. `.dev.vars.example` lists every Env secret with placeholder values.
- [ ] **Step 2: Write failing tests** with a mocked `fetch` (vitest-pool-workers):
  - a first call fetches and caches
  - a second call within TTL makes no fetch
  - after TTL with upstream 500 → returns the stale body
  - no cache with upstream 500 → throws `CoinGeckoError` with status 500
  - the request carries the `x-cg-pro-api-key` header
- [ ] **Step 3:** Run `npm test -w worker`. Expected: FAIL.
- [ ] **Step 4:** Implement `client.ts` and `endpoints.ts`. Apply the migration locally with `wrangler d1 migrations apply moonmatch --local`.
- [ ] **Step 5:** Run `npm test -w worker`. Expected: PASS. Then `wrangler dev` + `curl localhost:8787/health` returns `{"ok":true}`.
- [ ] **Step 6:** Commit: `feat(worker): skeleton, D1 schema, cached CoinGecko client`

### Task 4: SIWS auth + JWT

**Files:**
- Create: `worker/src/auth/{siws.ts,jwt.ts,middleware.ts,routes.ts}`, `worker/test/auth.test.ts`

**Interfaces:**
- `GET /auth/nonce` → `{ nonce: string }` (16 random bytes, hex), stored in `nonces`, valid for 10 min.
- `POST /auth/verify` body `{ address: string; signedMessage: string /*base64*/; signature: string /*base64*/ }` → `{ token: string; wallet: string }`.
  - Verifies the ed25519 signature over `signedMessage` with `@noble/curves/ed25519`.
  - Parses the SIWS text with `parseSignInMessage` from `@solana/wallet-standard-util`.
  - Checks domain = `moonmatch.app` (constant `SIWS_DOMAIN`), the nonce exists and is unexpired (then deletes it), and address = message address.
  - Upserts `users`.
- `signJwt(env, wallet): Promise<string>` (HS256 via `hono/jwt`, `exp` = 7 days). `requireAuth` middleware sets `c.var.wallet` and returns 401 otherwise.
- The SIWS statement shown to the user, exactly: `Sign in to Moonmatch`.

- [ ] **Step 1: Write failing tests** using a generated ed25519 keypair:
  - happy path returns a token and the wallet
  - a reused nonce → 401
  - an expired nonce (11 min) → 401
  - a wrong domain → 401
  - a signature from another key → 401
  - `requireAuth` without a header → 401; with a valid token → handler sees the wallet
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): SIWS login and JWT auth`

### Task 5: Flags + dealbreakers (pure logic)

**Files:**
- Create: `worker/src/deck/{flags.ts,filters.ts}`, `worker/test/flags.test.ts`, `worker/test/fixtures/token-info-*.json`

**Interfaces:**
- `computeFlags(input: FlagInput): Flag[]`, where `FlagInput = { mintAuthority: 'yes'|'no'|'unknown'|null; freezeAuthority: same; isHoneypot: 'yes'|'no'|'unknown'|null; top10PctExLp: number|null; devHoldingPct: number|null; liquidityUsd: number|null; gtScore: number|null; onBondingCurve: boolean; isRwa: boolean }`
- `toFlagInput(info: TokenInfoResponse, topHolders: TopHoldersResponse | null, pool: PoolAttrs, isRwa: boolean): FlagInput`. `top10PctExLp` sums the top 10 holders' percentages after removing holders whose address equals `pool.address` or that CoinGecko labels as a pool/LP.
- Rules and labels (exact copy):
  - mint yes & !isRwa → red `Dev can still mint`
  - freeze yes & !isRwa → red `Can freeze your tokens`
  - (mint or freeze yes) & isRwa → info `Issuer controls`
  - top10 > 50 → red `Top 10 wallets hold {n}%` (rounded)
  - dev > 5 → red `Dev still holds {n}%`
  - honeypot yes → red `Possible honeypot`
  - liquidity < 10000 → red `Liquidity under $10k`
  - mint no → green `No mint authority`
  - top10 ≤ 30 → green `Healthy holder spread`
  - gt ≥ 70 → green `GT Score {n}`
  - bonding curve → info `Still on bonding curve`
  - **Order:** red, then info, then green. A `null` input skips its rule.
- `passesDealbreakers(card: TokenCard, d: Dealbreakers, now: Date): boolean`:
  - a `null` liquidity fails when `minLiquidityUsd > 0`
  - a `null` top10 passes `maxTop10Pct`
  - `hideMintAuthority` drops cards with flag `mint_authority`
  - `hideFreezeAuthority` drops cards with `freeze_authority`
  - `hideHoneypots` drops cards with `honeypot`
  - a `null` `poolCreatedAt` fails when `minPoolAgeHours > 0`

- [ ] **Step 1: Write failing tests** with one case per rule above, including:
  - an RWA with mint yes → `Issuer controls` and no red mint flag
  - an all-null input → `[]` (Review Focus #2)
  - top10 calculated with the pool address excluded (fixture: pool holds 40%, others sum to 35% → `35`)
  - ordering
  - each dealbreaker branch
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. To find the dev-holding field, check a live `tokenInfo` response (it may sit in `holders` / `launchpad_details`). If it's absent, `toFlagInput` returns `null`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): token flags and dealbreaker filters`

### Task 6: Deck builder (Passport decks) + `/deck`

**Files:**
- Create: `worker/src/deck/{sources.ts,rwa.ts,build.ts,routes.ts}`, `worker/test/deck.test.ts`, fixtures

**Interfaces:**
- `GET /deck?deck=fresh|ai|rwa&cursor=<string?>&filters=<base64url JSON Dealbreakers?>` (auth) → `DeckPage` with up to 20 cards. Cached in KV per `(deck, cursor, filters)` for 60s.
- `sources.ts`, each returning `{ pools: PoolWithBaseToken[]; nextPage: number | null }`:
  - `freshSource(env, page)`: interleaves `newPools` and `trendingPools` page `page`, dedupes by base token mint, excludes base mints SOL `So11111111111111111111111111111111111111112`, USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` and USDT `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB`
  - `aiSource(env, page)`: picks the AI-agent category id from `categories()` (match on the id/name containing `ai-agent`, cached 24h), then `categoryPools` filtered to network `solana`
  - `rwaSource(env, page)`: `rwaMarkets` → for each RWA, `rwaById` → its Solana token(s)
- `rwa.ts`: `premiumPct(tokenPriceUsd: number, referencePriceUsd: number): number` = `(token / ref − 1) * 100`, rounded to 2 decimals.
- `build.ts`: `buildDeck(env, deck, cursor, filters): Promise<DeckPage>`.
  - Enriches each pool with `tokenInfo` + `topHolders(mint, 11)` (TTL 300s), then `toFlagInput`/`computeFlags` and maps to `TokenCard`.
  - Applies `passesDealbreakers`.
  - Keeps pulling source pages until it has 20 cards or has used 3 source pages per request. `nextCursor` = the next source page as a string, or `null`.
  - If a single token's enrichment fails, it keeps the card with null fields rather than dropping it.

- [ ] **Step 1: Write failing tests** with fixtures and mocked endpoints:
  - fresh dedupes and excludes SOL/USDC/USDT
  - a filtered-out majority triggers extra page pulls but never more than 3
  - `nextCursor` advances
  - one token's info 500 → the card is still present with `gtScore: null`
  - `premiumPct(101, 100) === 1`
  - an rwa card has `rwa.issuer` set and `Issuer controls` instead of red mint flags
  - an unauthenticated call → 401
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS. Then `wrangler dev` with the real key in `.dev.vars`: `curl` with a dev token for `/deck?deck=fresh` returns 20 cards with real symbols.
- [ ] **Step 5:** Commit: `feat(worker): Passport decks and enriched cards`

### Task 7: Token detail routes + smart money

**Files:**
- Create: `worker/src/token/{smartMoney.ts,routes.ts}`, `worker/test/token.test.ts`

**Interfaces:**
- `GET /token/:mint` → `TokenCard` (same builder as the deck, single token).
- `GET /token/:mint/chart?pool=&tf=minute|hour|day` → `{ points: { t: number; c: number }[] }` (TTL 300s).
- `GET /token/:mint/holders` → `{ holders: { address: string; pct: number; label: string | null }[] }` (top 10).
- `GET /token/:mint/trades` → `{ trades: { t: string; side: 'buy'|'sell'; usd: number; wallet: string }[] }` (latest 20).
- `GET /token/:mint/smart-money` → `SmartMoney` (TTL 600s).
- `smartMoneyVerdict(traders: TopTrader[]): SmartMoney`, where `SmartMoney = { verdict: 'in'|'split'|'exited'|'unknown'; provenIn: number; provenTotal: number; label: string }`.
  - Drop bots/market makers: buy count + sell count > 300, or |buyUsd − sellUsd| / max(buyUsd, sellUsd) < 0.05 with both > 0.
  - Keep `realizedPnlUsd > 0`, sort by realized PnL descending, take the top 3. "Still in" = current balance > 0.
  - All 3 in → `in`, label `Smart money still in`. None → `exited`, `Smart money exited`. Otherwise `split`, `Smart money split: {in} of {total} still in`. No proven traders → `unknown`, `Not enough trader history`.
  - Field names follow the live top-traders response; confirm in the docs.

- [ ] **Step 1: Write failing tests** for `smartMoneyVerdict`: each verdict branch, bot exclusion by count, market-maker exclusion by balanced volume, and route shapes with mocked endpoints.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): token detail endpoints and smart-money verdict`

### Task 8: Faucet, perks, `/me`, allowance

**Files:**
- Create: `worker/src/solana/{rpc.ts,faucet.ts,perks.ts}`, `worker/src/me/routes.ts`, `worker/test/me.test.ts`

**Interfaces:**
- `rpc(env, network)`: `Connection` for `DEVNET_RPC_URL` / `MAINNET_RPC_URL`.
- `POST /faucet` (auth) → one of:
  - `{ sent: true; signature: string }`
  - `{ sent: false; reason: 'balance_ok' | 'cooldown' }`
  - HTTP 503 `{ error: 'faucet_unavailable' }` when the transfer fails (Review Focus #1)

  It uses the `FAUCET` constants and records `faucet_drops`.
- `getPerks(env, wallet): Promise<{ verifiedSeeker: boolean; skrHolder: boolean }>`, cached in KV for 1h.
  - SKR: the parsed token balance of the SKR mint ≥ `ALLOWANCE.skrThreshold`.
  - SGT: the wallet holds a token from the official Seeker Genesis Token mint/collection.
  - The builder copies both addresses from the Solana Mobile docs into constants `SKR_MINT`, `SGT_COLLECTION` with a source-URL comment.
- `dailyAllowance(p: { verifiedSeeker: boolean; skrHolder: boolean }): number` = `50 + (skr ? 25 : 0) + (seeker ? 10 : 0)`.
- `GET /me` (auth) → `Me`, where `rightSwipesUsedToday` counts `swipes` rows for the wallet since 00:00 UTC (both networks) and `spend` = the stored `spend_json` or `DEFAULT_SPEND`.

- [ ] **Step 1: Write failing tests:**
  - balance 0.01 → sends, and a second call → `cooldown`
  - balance 0.5 → `balance_ok`
  - transfer throws → 503 `faucet_unavailable`
  - `dailyAllowance` gives 50 / 75 / 60 / 85 for the four combinations
  - `/me` defaults `spend` to `DEFAULT_SPEND`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): devnet faucet, Seeker/SKR perks, /me`

### Task 9: Swipe verification and recording

**Files:**
- Create: `worker/src/solana/verifySwipe.ts`, `worker/src/swipes/routes.ts`, `worker/test/swipes.test.ts`, fixtures `tx-devnet-like.json`, `tx-mainnet-swap.json`

**Interfaces:**
- `POST /swipes` (auth) body `{ signature: string; network: Network; mint: string; deck: DeckId; kind: SwipeKind }` → `{ recorded: true; match: MatchRow }`, or 400 `{ error: 'verification_failed', detail }`, or 429 `{ error: 'allowance_exceeded' }`.
- `verifyDevnetLike(env, wallet, mint, kind)`:
  - derives the Like PDA `[LIKE_SEED, wallet, mint]` with `MOONMATCH_PROGRAM_ID`
  - fetches the account and decodes it with `decodeLikeAccount`
  - requires `user === wallet`, `mint === mint`, and `kind` matching (super = 1)
  - plus `getTransaction(signature)`: `meta.err === null` and the wallet is a signer
- `verifyMainnetSwap(tx: ParsedTransactionWithMeta, wallet, mint): { ok: boolean; side: 'buy' | 'sell'; lamportsSpent: number }`, a pure function:
  - the wallet is a signer, `meta.err` is null
  - the wallet's post − pre token balance for `mint` is > 0 (buy) or < 0 (sell)
  - `lamportsSpent` = pre − post SOL of the wallet
- **On success:**
  - `entryPriceUsd` = the Worker's `tokenPrices([mint])` now
  - `usdAmount` = `lamportsSpent / 1e9 * solPriceUsd` (mainnet buys) or `null`
  - inserts into `swipes` (signature UNIQUE makes it idempotent and returns the existing row)
  - sells are recorded with kind `like` and a negative `usd_amount`; they don't count toward the allowance
- **Allowance:** before verifying, if `rightSwipesUsedToday >= dailyAllowance` → 429.

- [ ] **Step 1: Write failing tests:**
  - devnet happy path (mock RPC + Like buffer)
  - PDA user mismatch → 400
  - kind mismatch → 400
  - `meta.err` set → 400
  - mainnet fixture buy → `side: 'buy'` with the correct `lamportsSpent`
  - a wrong mint → `ok: false`
  - a duplicate signature → the same row, no second insert
  - the allowance hit → 429
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): verify and record devnet likes and mainnet swaps`

### Task 10: Jupiter swaps + spend limits + settings

**Files:**
- Create: `worker/src/swap/{jupiter.ts,limits.ts,routes.ts}`, `worker/test/swap.test.ts`

**Interfaces:**
- `buildJupiterSwap(env, p: { inputMint: string; outputMint: string; amount: string /*base units*/; slippageBps: number; userPublicKey: string }): Promise<{ swapTransaction: string /*base64 v0 tx*/; outAmount: string; priceImpactPct: number; lastValidBlockHeight: number }>`. Before coding, the builder confirms the current Jupiter quote/swap endpoints and whether a key is required (`JUPITER_API_URL`, optional `JUPITER_API_KEY`). Jupiter "no route" maps to `NoRouteError`.
- `checkBuyAllowed(s: SpendSettings, spentTodayUsd: number, usd: number): { ok: true } | { ok: false; error: 'over_per_buy' | 'over_daily_cap' }`, where per-buy uses `SPEND_LIMITS.maxPerBuyUsd` and the daily check uses `s.dailyCapUsd`.
- `POST /swap/build` (auth) body `{ mint: string; side: 'buy' | 'sell'; usd?: number; percent?: number }` → `{ swapTransaction, outAmount, priceImpactPct, lastValidBlockHeight, usd }`.
  - Buy: lamports = `usd / solPriceUsd * 1e9` (floor), input SOL mint, output mint.
  - Sell: reads the wallet's token balance via mainnet RPC, `amount = balance * percent / 100`.
  - Errors: 400 `over_per_buy` / `over_daily_cap`, 422 `no_route`.
  - `spentTodayUsd` = sum of today's positive mainnet `usd_amount`.
- `PUT /settings` (auth) body `{ spend?: SpendSettings; alertsEnabled?: boolean }`. It validates with `validateSpendSettings` (400 with the error) and stores the values.
- `GET /swap/tradable/:mint` → `{ tradable: boolean }` (quote for $1, cached 5 min).

- [ ] **Step 1: Write failing tests:**
  - `checkBuyAllowed` (51 → `over_per_buy`; spent 95 + 10 with cap 100 → `over_daily_cap`; spent 0 + 10 → ok)
  - the build route converts USD→lamports correctly with a mocked SOL price of 200 (`usd: 5` → `25000000`)
  - a sell with 50% of a balance of 1000 → amount `500`
  - Jupiter no-route → 422
  - `PUT /settings` with an invalid slippage → 400
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): Jupiter buy/sell building with user spend limits`

### Task 11: Matches, Taste Score, leaderboard

**Files:**
- Create: `worker/src/matches/{taste.ts,routes.ts}`, `worker/test/matches.test.ts`

**Interfaces:**
- `tasteScore(picks: { entryPriceUsd: number; currentPriceUsd: number | null; kind: SwipeKind }[]): { score: number; hitRate: number; picks: number }`:
  - skips picks with a null current price
  - return = clamp(current/entry − 1, −5, 5)
  - weighted mean with super weight 2, ×100 (percent), 1 decimal
  - hitRate = % of picks with return > 0, rounded integer
  - an empty list gives score 0, hitRate 0, picks 0
- `GET /matches?network=` (auth) → `{ matches: MatchRow[] }`. Current prices come from batched `tokenPrices` in chunks of 30 mints. Sell rows are excluded.
- `GET /leaderboard?network=&deck=` → `{ rows: LeaderRow[] }`: wallets with ≥ 5 picks, sorted by score descending, top 50, with perks from `getPerks`. Cached 60s.
- `GET /matches/wallet-pnl` (auth, mainnet) → passes through CoinGecko `walletPnl` mapped to `{ mint, symbol, valueUsd, unrealizedPnlUsd, realizedPnlUsd }[]`.

- [ ] **Step 1: Write failing tests** for `tasteScore`:
  - `[{1→2 like}]` → score 100, hitRate 100
  - `[{1→2 like}, {1→0.5 super}]` → `(100 + 2*(−50)) / 3 = 0`
  - a cap: `1→10` counts as 500
  - nulls skipped
  - empty input
  - the leaderboard excludes a 4-pick wallet and sorts correctly
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): matches, Taste Score and leaderboard`

### Task 12: Talk to the token

**Files:**
- Create: `worker/src/chat/{dataPack.ts,prompt.ts,anthropic.ts,routes.ts}`, `worker/test/chat.test.ts`

**Interfaces:**
- `buildDataPack(env, mint): Promise<DataPack>`, where `DataPack = { symbol; name; priceUsd; change24hPct; change7dPct; liquidityUsd; poolAgeHours; holders; top10Pct; flags: string[]; smartMoney: string; trades24h: { buys: number; sells: number; buyUsd: number; sellUsd: number }; rwa: { issuer; referencePriceUsd; premiumPct } | null }`. Nulls stay null. Cached 120s.
- `systemPrompt(pack: DataPack): string` must contain, verbatim:
  - `You are $${symbol}, a token, speaking in first person. Be playful and honest.`
  - `Use only numbers from DATA. If DATA lacks something, say you don't know.`
  - `When asked about safety or buying, always state every red flag in DATA.`
  - `Never tell the user to buy or sell. Say "not financial advice" when discussing buying.`
  - followed by `DATA:` + `JSON.stringify(pack)`
- `streamChat(env, system: string, messages: ChatMessage[]): ReadableStream`: Anthropic Messages API with streaming, `max_tokens: 400`. The model id is the latest Sonnet; the builder confirms it with the `claude-api` skill before coding.
- `POST /token/:mint/chat` (auth) body `{ messages: ChatMessage[] }` (last 10 kept) → a `text/event-stream` of text deltas. 429 `chat_limit` after `CHAT_DAILY_LIMIT` messages that day (via `chat_usage`).

- [ ] **Step 1: Write failing tests:**
  - `systemPrompt` contains all four rule lines and the symbol
  - `buildDataPack` maps flags to label strings and keeps nulls
  - the route streams mocked Anthropic deltas in order
  - the 31st message of the day → 429
  - messages beyond 10 are trimmed
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS. Then with a real key in `wrangler dev`: `curl -N` the chat endpoint for a known mint with "Any red flags?" streams a first-person answer that mentions its actual flags.
- [ ] **Step 5:** Commit: `feat(worker): talk-to-the-token chat grounded in CoinGecko data`

### Task 13: Ghosted push alerts

**Files:**
- Create: `worker/src/push/{rules.ts,expo.ts,cron.ts,routes.ts}`, `worker/test/push.test.ts`

**Interfaces:**
- `POST /push/register` (auth) body `{ token: string }` → `{ ok: true }` (upsert `push_tokens`).
- `ghostReason(input: { entryPriceUsd: number; priceNow: number; price1hAgo: number | null; liq1hAgo: number | null; liqNow: number | null }): 'since_like' | 'one_hour' | 'liquidity' | null`. Precedence: liquidity, then one_hour, then since_like. Thresholds come from `GHOST`.
- `ghostMessage(symbol: string, reason, pct: number): { title: string; body: string }`:
  - title `👻 $${symbol} ghosted you`
  - body `${pct}% since you matched` / `${pct}% in the last hour` / `Liquidity fell ${pct}% in the last hour`
- `runGhostCron(env)` (wired to `scheduled()`):
  - loads distinct liked mints of users with `alerts_enabled = 1` and push tokens
  - one batched price call + per-pool liquidity from cached pool data
  - writes `snapshots`, prunes snapshots older than 2h
  - for each (user, mint): `ghostReason`, skip if `alerts_sent` exists within 6h, else send via Expo push (`https://exp.host/--/api/v2/push/send`) with `data: { url: 'moonmatch://matches?mint=<mint>&network=<network>' }` and insert `alerts_sent`

- [ ] **Step 1: Write failing tests:**
  - `ghostReason` at each threshold and just inside it (−29.9% → null)
  - precedence
  - `ghostMessage` copy
  - cron sends once and the second run within 6h sends nothing (mocked fetch)
  - a user with `alerts_enabled = 0` is skipped
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): Ghosted push alerts via cron`

### Task 14: Deploy worker

**Files:**
- Modify: `worker/wrangler.toml` (real D1/KV ids)

- [ ] **Step 1:**
  1. `wrangler d1 create moonmatch`, `wrangler kv namespace create CACHE`, and put the ids in `wrangler.toml`.
  2. `wrangler d1 migrations apply moonmatch --remote`.
  3. `wrangler secret put` for each secret.
  4. Generate the faucet keypair (`solana-keygen new -o faucet.json`, kept outside the repo) and fund it with `solana airdrop 5 <pubkey> --url devnet`. Then base58-encode the secret key into `DEVNET_FAUCET_SECRET_KEY`.
- [ ] **Step 2:** Run `wrangler deploy`. Verify: `curl https://<worker>.workers.dev/health` returns `{"ok":true}`, and `curl .../auth/nonce` returns a nonce.
- [ ] **Step 3:** Run the full suite with `npm test -w worker`. Expected: all PASS.
- [ ] **Step 4:** Commit: `chore(worker): production config`

---

## Phase 3: App

### Task 15: Scaffold app from the official template + dev build on phone

**Files:**
- Create: `app/` via `npx solana-mobile@latest create app --template expo-kit-minimal`, `app/eas.json`, `app/metro.config.js` (watch `../shared`)

- [ ] **Step 1:** Scaffold. Add `"@moonmatch/shared": "*"` to `app/package.json`. Configure Metro for the monorepo (watchFolders = repo root, nodeModulesPaths). Set the app scheme to `moonmatch` in `app.json`.
- [ ] **Step 2:** In `eas.json`, add profiles `development` (developmentClient, apk), `preview` (apk) and `production`. Run `npx eas login` (the user does this: `! npx eas login`). Then `npx eas build -p android --profile development`.
- [ ] **Step 3:** Install the dev build APK on the user's phone. Also install the Solana Mobile Fake Wallet APK (from the MWA releases page). Run `npx expo start --dev-client`. Verify: the template's connect + sign-message flow succeeds with the Fake Wallet and with the user's real wallet.
- [ ] **Step 4:** Read how the template wires Seeker Connect vs. plain MWA, and note the exported hook/function names in `app/src/wallet/README.md` (one paragraph) for Task 16.
- [ ] **Step 5:** Commit: `chore(app): scaffold from expo-kit-minimal with EAS dev build`

### Task 16: API client, store, SIWS onboarding

**Files:**
- Create: `app/src/api/client.ts`, `app/src/state/store.ts`, `app/src/wallet/{auth.ts,sign.ts}`, `app/app/onboarding.tsx`, `app/src/theme.ts`, `app/src/components/{Toast.tsx,NetworkToggle.tsx}`, `app/__tests__/{store,client}.test.ts`
- Modify: `app/app/_layout.tsx`

**Interfaces:**
- `store.ts` (zustand + persist; JWT in `expo-secure-store`, the rest in AsyncStorage):
  - `{ jwt: string | null; wallet: string | null; network: Network; dealbreakers: Dealbreakers; activeDeck: DeckId; presetUsd: number; me: Me | null }`
  - actions `setNetwork`, `setDealbreakers`, `setDeck`, `setPresetUsd`, `setSession(jwt, wallet)`, `logout()`
  - defaults: `network: 'devnet'`, `DEFAULT_DEALBREAKERS`, `activeDeck: 'fresh'`, `presetUsd: 1`
- `api` in `client.ts`: `createApi(baseUrl: string, getJwt: () => string | null)`. It returns typed methods for every Worker endpoint in Tasks 4–13 (names mirror routes: `nonce`, `verify`, `me`, `deck`, `token`, `chart`, `holders`, `trades`, `smartMoney`, `chat` (returns an async iterator of text), `faucet`, `swapBuild`, `tradable`, `recordSwipe`, `matches`, `walletPnl`, `leaderboard`, `registerPush`, `putSettings`). On non-2xx it throws `ApiError { status: number; code: string }`, where `code` is the body's `error`. The base URL comes from `EXPO_PUBLIC_API_URL` (not a secret).
- `signIn(): Promise<{ jwt: string; wallet: string }>` in `wallet/auth.ts`:
  1. gets the nonce
  2. MWA/Seeker Connect `authorize` with `sign_in_payload { domain: 'moonmatch.app', statement: 'Sign in to Moonmatch', nonce, issuedAt }`
  3. if there's no `sign_in_result`, builds the same SIWS text and calls `signMessages` (fallback)
  4. calls `verify`
  5. caches the MWA `auth_token`
- `withWallet<T>(network: Network, fn: (wallet) => Promise<T>): Promise<T>` in `wallet/sign.ts`: opens an MWA session with chain `solana:devnet` / `solana:mainnet` and reauthorizes with the cached `auth_token`. It maps a user rejection to `WalletRejectedError` and other session failures to `WalletUnavailableError`.

- [ ] **Step 1: Write failing tests:**
  - store defaults equal the constants
  - `logout` clears the jwt and wallet but keeps dealbreakers
  - `createApi` adds `Authorization: Bearer <jwt>`
  - a 429 body `{error:'allowance_exceeded'}` → `ApiError` with `code === 'allowance_exceeded'`
- [ ] **Step 2:** Run `npm test -w app`. Expected: FAIL.
- [ ] **Step 3:** Implement. The onboarding screen has the logo, the one-line pitch "Swipe tokens. See the red flags. Match on-chain.", a primary button "Connect with Seeker" (Seeker Connect, falling back to "Connect wallet" via MWA when not on a Seeker), and `Data by Coingecko API` in the footer. `_layout.tsx` routes to onboarding when `jwt` is null.
- [ ] **Step 4:** Run tests. Expected: PASS. On the phone: one prompt signs in with a SIWS-capable wallet, and the app lands on the tabs. With the Fake Wallet: sign-in completes (one or two prompts).
- [ ] **Step 5:** Commit: `feat(app): SIWS onboarding, API client and store`

### Task 17: Deck UI (cards, Passport, flags, sparkline, shake undo)

**Files:**
- Create: `app/src/deck/{SwipeDeck.tsx,TokenCard.tsx,FlagChip.tsx,Sparkline.tsx,PassportTabs.tsx,useShakeUndo.ts}`, `app/src/components/{Attribution.tsx,MainnetOnly.tsx}`, `app/app/(tabs)/{_layout,index}.tsx`, `app/__tests__/{TokenCard,useShakeUndo}.test.tsx`

**Interfaces:**
- `<SwipeDeck cards={TokenCard[]} onSwipe={(card, dir: 'left'|'right'|'up') => Promise<'advance'|'return'>} onTap={(card) => void} onNeedMore={() => void} />`:
  - Gesture Handler pan + Reanimated
  - commit thresholds: |dx| > 120 for left/right, dy < −120 for up
  - haptics on commit
  - if `onSwipe` resolves `'return'`, the card springs back to the top
  - calls `onNeedMore` when 3 cards remain
  - Like / Pass / Super buttons below the deck
- `<TokenCard card />`: the layout from spec §5.5:
  - image, or a placeholder initial when `imageUrl` is null
  - `$SYMBOL · name`, "Born {relative age}" (or "Age n/a")
  - price (or `n/a`), 24h %
  - `<Sparkline>`
  - liquidity · holders (`n/a` when null)
  - the first 3 flags as `<FlagChip>`
  - RWA cards add `Issuer {issuer} · {premiumPct}% vs real asset`
  - `<Attribution/>`
- `useShakeUndo(onUndo: () => void, opts?: { threshold?: number /*g, default 1.8*/; cooldownMs?: number /*default 1500*/ })`: an expo-sensors accelerometer listener.
- `useUndoStack()`: `{ pushLeft(card), popLeft(): TokenCard | null }`. Only left swipes are pushed.
- `<PassportTabs value={DeckId} onChange />`: labels `Solana Fresh`, `AI Tokens`, `Stocks & RWAs`.
- The deck screen loads `/deck` with the store's deck + dealbreakers (base64url), prefetches the next 3 cards' charts, and has `<NetworkToggle/>` in the header. Tapping a card → `router.push('/token/' + mint)`.

- [ ] **Step 1: Write failing tests:**
  - TokenCard with all-null fields renders `n/a` and the placeholder without throwing (Review Focus #2)
  - it renders exactly 3 flags when given 5
  - an RWA card shows the premium line
  - the attribution text is present
  - `useUndoStack` pops only left-swiped cards, LIFO
  - `useShakeUndo` fires once per cooldown for a simulated magnitude spike
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, with the theme from `theme.ts` (dark, bold gradients, rounded 24px cards, large emoji flags).
- [ ] **Step 4:** Run tests. Expected: PASS. On the phone: real cards load, swipe gestures and haptics work, Passport tabs switch decks, and shake brings back the last left-swiped card.
- [ ] **Step 5:** Commit: `feat(app): swipe deck with Passport, flags and shake-to-undo`

### Task 18: Practice right swipe (devnet like on our program)

**Files:**
- Create: `app/src/solana/likeTx.ts`, `app/src/deck/{useSwipeActions.ts,MatchOverlay.tsx}`, `app/__tests__/{likeTx,useSwipeActions}.test.ts`

**Interfaces:**
- `buildLikeTx(p: { wallet: PublicKey; mint: PublicKey; kind: SwipeKind; profileExists: boolean; recentBlockhash: string }): Transaction`. It includes `init_profile` first when `!profileExists`, then `like(kind === 'super' ? 1 : 0)`. Instructions are encoded from the shared IDL (Anchor discriminator `sha256("global:<name>")[0..8]`).
- `useSwipeActions()` → `{ onSwipe(card, dir): Promise<'advance' | 'return'> }`:
  - **left:** push to the undo stack, `'advance'`
  - **right/up on devnet:**
    1. if the `me` allowance is used up → toast `You're out of right swipes today 💔`, `'return'`
    2. check the devnet balance; if < 0.02, call `api.faucet()`; on `ApiError 503` → toast `Couldn't top up practice SOL, try again shortly`, `'return'`
    3. check whether the Like PDA already exists; if so → toast `Already matched 💘`, `'advance'`
    4. `withWallet('devnet', signAndSendTransactions(buildLikeTx(...)))`
    5. on `WalletRejectedError` / `WalletUnavailableError` → `'return'`, silently for a rejection and with toast `Wallet unavailable` otherwise
    6. on success → `api.recordSwipe(...)`, show `<MatchOverlay>` for 1500 ms (`It's a Match! 💘`, Solscan devnet link `https://solscan.io/tx/<sig>?cluster=devnet`), `'advance'`
  - **right/up on mainnet:** delegates to `useSwap().buy(card, kind)` (Task 19)
- A program error "already in use" from a race also maps to `Already matched 💘`.

- [ ] **Step 1: Write failing tests:**
  - `buildLikeTx` with `profileExists: false` has 2 instructions in order `init_profile`, `like`; with true, 1
  - the like instruction data's first 8 bytes equal the IDL discriminator, and byte 8 is `1` for super
  - `useSwipeActions` with a mocked wallet:
    - a rejection → `'return'` and `recordSwipe` not called (Review Focus #3)
    - an existing PDA → `'advance'` + toast `Already matched 💘` (Review Focus #4)
    - faucet 503 → `'return'` + toast (Review Focus #1)
    - success → `recordSwipe` called with the signature, network `devnet`, and kind
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: PASS. On the phone with the Fake Wallet (fresh, 0 SOL): a right swipe → auto faucet → sign → Match overlay, and the Solscan link shows our program's `like`. Swiping the same token again (via a re-fetch) → `Already matched 💘`.
- [ ] **Step 5:** Commit: `feat(app): devnet likes on the Moonmatch program`

### Task 19: Mainnet buy/sell, confirm sheet, settings

**Files:**
- Create: `app/src/swap/{ConfirmSheet.tsx,useSwap.ts}`, `app/app/settings.tsx`, `app/__tests__/{useSwap,ConfirmSheet,settings}.test.tsx`

**Interfaces:**
- `useSwap()` → `{ buy(card: TokenCard, kind: SwipeKind): Promise<'advance'|'return'>; sell(mint: string, percent: number): Promise<boolean> }`:
  1. `api.swapBuild`, mapping `over_per_buy` → toast `Over your $50 per-buy limit`, `over_daily_cap` → `Daily limit reached, change it in Settings`, `no_route` → `Not tradable yet`
  2. show `<ConfirmSheet>`; cancel → `'return'`
  3. `withWallet('mainnet', signAndSendTransactions(VersionedTransaction.deserialize(base64)))`
  4. **if it fails with blockhash expired / "block height exceeded":** rebuild once and re-prompt. A second failure → toast `Price moved, try again` (Review Focus #5)
  5. `api.recordSwipe` → Match overlay with a Solscan mainnet link
- `<ConfirmSheet quote={{ usd, outAmount, symbol, priceImpactPct, slippageBps }} side onConfirm onCancel />` shows `You pay ~$${usd} in SOL`, `You get ~${outAmount} ${symbol}`, `Price impact ${n}%` (red if > 5), `Max slippage ${bps/100}%`, `Data by Coingecko API`.
- Cards on mainnet call `api.tradable(mint)`. When it's false, the card shows a `Not tradable yet` badge and right/up swipes return with that toast.
- `settings.tsx` sections:
  - **Network:** Practice/Real
  - **Buy amount:** presets editable, each ≤ 50
  - **Super Like:** fixed 3×, labeled
  - **Daily cap:** 0–500
  - **Max slippage:** 1–10%
  - **Dealbreakers:** every field of `Dealbreakers`
  - **Ghosted alerts:** on/off
  - **Disconnect**

  Saving calls `validateSpendSettings` first (inline error text), then `api.putSettings`. In Practice mode, the spending sections show `<MainnetOnly/>`.

- [ ] **Step 1: Write failing tests:**
  - `useSwap` maps each API error code to its toast
  - a first-attempt blockhash-expired error triggers exactly one rebuild and re-prompt, a second → `Price moved, try again`
  - cancelling the confirm sheet → `'return'` without signing
  - ConfirmSheet shows red impact at 6%
  - the settings save with a preset of 60 shows the validation error and doesn't call the API
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: PASS. On the phone with the user's funded wallet: switch to Real, buy a liquid token for $1 → confirm → sign → Match, and the token appears in the wallet. Sell 100% from Matches (Task 21) works.
- [ ] **Step 5:** Commit: `feat(app): mainnet buy/sell with confirm sheet and configurable limits`

### Task 20: Token detail sheet + Talk to the token

**Files:**
- Create: `app/app/token/[mint].tsx`, `app/app/chat/[mint].tsx`, `app/__tests__/chat.test.tsx`

**Interfaces:**
- **Detail screen:**
  - header card (reuse `<TokenCard>` compact)
  - chart with `1H / 1D / 7D` switch (`api.chart` with tf `minute`/`hour`/`day`)
  - full flag list
  - smart-money verdict line (`api.smartMoney`)
  - top 10 holders list
  - latest 20 trades
  - buttons `Talk to me 💬`, `Like`, `Pass`
  - `<Attribution/>`
- **Chat screen:**
  - token image avatar
  - suggested question chips `Why are you pumping?`, `Who holds you?`, `Any red flags?`
  - streamed assistant text rendered incrementally from `api.chat`, with `Data by Coingecko API` under assistant messages
  - `ApiError 429 chat_limit` → inline `You've chatted enough for today, come back tomorrow`

- [ ] **Step 1: Write failing tests:** the chat screen appends streamed chunks into one assistant bubble in order; tapping a chip sends that text; a 429 shows the limit message.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: PASS. On the phone: open a 🚩 token, ask "Any red flags?", and the reply streams and names its flags.
- [ ] **Step 5:** Commit: `feat(app): token detail and talk-to-the-token chat`

### Task 21: Matches, leaderboard, profile, share cards

**Files:**
- Create: `app/app/(tabs)/{matches,leaderboard,profile}.tsx`, `app/src/share/ShareCard.tsx`, `app/__tests__/{matches,ShareCard}.test.tsx`

**Interfaces:**
- **Matches:**
  - `api.matches(network)` list rows: image, symbol, `Matched at $x`, `Now $y`, `±z%` coloured, buttons `Talk 💬`, `Share`, and on mainnet `Sell` (→ ConfirmSheet with percent 25/50/100)
  - in Practice, the Sell button shows `<MainnetOnly/>`
  - on mainnet, a header card with `api.walletPnl()` totals
  - deep-link param `mint` scrolls to and highlights that row and, on mainnet, opens Sell
- **Leaderboard:** network + deck filters, rows with rank, short wallet (`Ab12…9xYz`), score %, hit rate, picks, `Verified Seeker ✓` and SKR flair.
- **Profile:** wallet, badges from `me`, your Taste Score (`tasteScore` from your matches; show "Make 5 picks to join the leaderboard" when < 5), swipes left today `{used}/{allowance}`, and a link to Settings.
- `<ShareCard variant="match" | "dating" | "breakup" data={{ symbol, imageUrl, changePct, tasteScore }} />`:
  - titles `It's a Match 💘` / `Still dating, ${changePct}%` / `We broke up 💔 (${changePct}%)`
  - footer `Data by Coingecko API · moonmatch`
  - captured with `react-native-view-shot` → `Sharing.shareAsync`
  - the variant is chosen by `changePct >= 0 ? 'dating' : 'breakup'`, or `match` right after a swipe

- [ ] **Step 1: Write failing tests:**
  - Matches in Practice shows the `Mainnet only` tag on Sell
  - negative change renders red
  - ShareCard picks `breakup` for −12 and renders `We broke up 💔 (-12%)`
  - the profile shows the "Make 5 picks" message for 3 picks
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: PASS. On the phone: matches show real current prices, sharing opens the Android share sheet with the image, and the leaderboard loads.
- [ ] **Step 5:** Commit: `feat(app): matches, leaderboard, profile and share cards`

### Task 22: Push registration + deep links

**Files:**
- Create: `app/src/push/register.ts`
- Modify: `app/app/_layout.tsx`, `app/app.json` (expo-notifications plugin, FCM `google-services.json` path, gitignored if it holds keys)

**Interfaces:**
- `registerForPush(): Promise<string | null>`: requests permission, gets the Expo push token (projectId from EAS config), calls `api.registerPush`. Called after sign-in and when alerts are turned on.
- A notification tap with `data.url` opens it through Expo Router (`moonmatch://matches?mint=…&network=…` → switch the store network to the given network, then navigate to Matches with `mint`).

- [ ] **Step 1:** Set up FCM credentials for the Android app in EAS (`npx eas credentials`) and rebuild the dev client.
- [ ] **Step 2:** Implement, then verify on the phone:
  1. sign in, allow notifications
  2. trigger a test push with `curl -X POST https://exp.host/--/api/v2/push/send` using the registered token and `data.url`
  3. tapping it opens Matches at that token
- [ ] **Step 3:** Verify the cron path end to end: temporarily insert a `swipes` row with an inflated `entry_price_usd` in remote D1 for your wallet. Within 2 minutes a `👻 … ghosted you` push arrives. Then delete the row.
- [ ] **Step 4:** Commit: `feat(app): push registration and Ghosted deep links`

---

## Phase 4: Ship

### Task 23: Release APK + judge-path verification

**Files:**
- Modify: `app/app.json` (name `Moonmatch`, icon, splash, versionCode)

- [ ] **Step 1:** Set `EXPO_PUBLIC_API_URL` to the deployed worker in the EAS `preview` profile env. Run `npx eas build -p android --profile preview`, then download the APK.
- [ ] **Step 2:** Do the judge simulation on the phone: uninstall the dev build, install the preview APK and the Fake Wallet (new, empty), then:
  1. onboarding sign-in
  2. Practice right swipe (faucet auto-tops up) → Match + devnet Solscan link
  3. left swipe + shake undo
  4. Passport tabs
  5. detail + chat
  6. Matches + leaderboard + profile
  7. Real mode shows a `Mainnet only` / confirm path and a clean error with no funds

  Every step passes without a crash.
- [ ] **Step 3:** With the user's funded wallet: a $1 mainnet buy and a sell succeed from the APK.
- [ ] **Step 4:** Commit: `chore(app): release config`

### Task 24: README, examples, GitHub release

**Files:**
- Create: `README.md`, `app/.env.example`, `docs/screenshots/*.png` (4 screenshots from the phone)
- Verify: `worker/.dev.vars.example`

- [ ] **Step 1:** Write `README.md` with these sections, in order:
  - pitch + demo video link
  - **Download APK** (GitHub release link)
  - features
  - **How Coingecko API is used** (a table of each endpoint → which screen/feature)
  - **How Solana Mobile is used** (Seeker Connect + SIWS, MWA `signAndSendTransactions` on devnet and mainnet, the on-chain program, the Seeker Genesis Token badge and SKR perks)
  - architecture diagram (from spec §5.1)
  - setup steps for worker, program and app, with `.env.example` usage
  - judge quick-start (install APK + Fake Wallet, the app funds practice SOL automatically)
  - a note that the project was built during the hackathon from 2026-12-01
  - attribution
- [ ] **Step 2:** Run a secret scan: `git log -p | grep -E "CG-[A-Za-z0-9]{20,}|sk-ant-"` returns nothing. `git ls-files | grep -E "\.dev\.vars$|keypair|\.env$"` returns nothing.
- [ ] **Step 3:** The user creates a public GitHub repo. Push, then `gh release create v1.0.0 <apk> --title "Moonmatch v1.0.0" --notes "Installable APK for judges"`.
- [ ] **Step 4:** Commit: `docs: submission README, screenshots, env examples`
