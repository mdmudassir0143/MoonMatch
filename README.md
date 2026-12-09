<div align="center">

<img src="docs/brand/social-preview.png" alt="Moonmatch: Tinder for tokens" />

# Moonmatch

### Tinder for tokens. Swipe tokens. See the red flags. Match on-chain.

A native Android app for the **Solana Seeker** that turns token discovery into a dating game.
Every card is a real Solana token with live **CoinGecko** data and honest red flags.
Swipe right to match, chat with the token, and build a provable on-chain track record.

[**Download the APK**](https://github.com/mdmudassir0143/MoonMatch/releases/latest) ·
[**Watch the demo**](#demo) ·
[**Judge quick start**](#judge-quick-start)

<br/>

![Solana](https://img.shields.io/badge/Solana-devnet%20%2B%20mainnet-14F195?style=flat-square&logo=solana&logoColor=white)
![Seeker](https://img.shields.io/badge/Solana%20Mobile-Seeker%20Connect%20%2B%20MWA-FF3B5C?style=flat-square)
![CoinGecko](https://img.shields.io/badge/Data-CoinGecko%20API-8BC53F?style=flat-square)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?style=flat-square&logo=expo&logoColor=white)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?style=flat-square&logo=cloudflare&logoColor=white)

</div>

---

## Screenshots

<div align="center">

| Deck | Price | Date size | Phantom |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/deck.jpg" width="190" alt="Swipe deck" /> | <img src="docs/screenshots/price.jpg" width="190" alt="Price page of a card" /> | <img src="docs/screenshots/date-size.jpg" width="190" alt="How serious are you? date sizes" /> | <img src="docs/screenshots/phantom.jpg" width="190" alt="Phantom confirm transaction" /> |

| It's a date | Your position | Chat | Matches |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/its-a-date.jpg" width="190" alt="It's a date" /> | <img src="docs/screenshots/position.jpg" width="190" alt="Your position on the token profile" /> | <img src="docs/screenshots/chat.jpg" width="190" alt="Talk to the token" /> | <img src="docs/screenshots/matches.jpg" width="190" alt="Matches with Dating and Exes" /> |

<sub>Real screenshots from v1.1.0 on an Android phone (Redmi Note 9 Pro Max) with Phantom, in Commit mode on mainnet.</sub>

</div>

## Demo

<div align="center">

<a href="https://www.youtube.com/watch?v=NS9B8Fp5-8s"><img src="docs/brand/demo-thumbnail.jpg" width="720" alt="Watch the Moonmatch demo on YouTube (2:52)" /></a>

<sub>Click to watch on YouTube · 2:52 · Phantom on Android, real mainnet swaps</sub>

</div>

---

## Why Moonmatch

Thousands of new tokens launch on Solana every day. Most people find them through noisy group chats and buy blind.
Moonmatch puts one token in front of you at a time, shows you what actually matters (liquidity, holder concentration,
mint and freeze authority, honeypot risk, what smart money is doing) and lets you decide with a swipe.

It only makes sense on a phone: thumb-swiping, haptics, shake-to-rewind, push alerts, and one-tap signing
with the Seeker's built-in wallet.

## How it works

| You do | What happens |
|---|---|
| **Swipe left** | Pass. Nothing is signed. |
| **Swipe right** | Go on a **date**. Pick how serious you are: **Coffee**, **Dinner**, **Weekend away** or a custom amount, check the details, then sign. |
| **Swipe up** | **Crush**, a strong like. Opens the same sheet with Weekend away pre-selected. |
| **Shake** | Rewind your last pass. |
| **Tap the card** | Flip through the token's four "photos": logo, price, safety check, admirers. |

When the date lands, **It's a date**: the token joins your Matches with a position (invested, holding, entry price),
you can **chat with it**, and Moonmatch tracks how it does from the moment you matched.

### Flirt vs Commit

| | Flirt (default) | Commit |
|---|---|---|
| Network | Solana devnet | Solana mainnet |
| Money | A **$1,000 date fund** of play money per wallet | Your SOL, with limits you set |
| Date sizes | Coffee $10 · Dinner $50 · Weekend away $250 | Coffee $1 · Dinner $5 · Weekend away $25 (max $50 a date) |
| A date | Signs a free `like` on the Moonmatch program and opens a paper position at the live price | Buys the token through a Jupiter swap |
| Another date | Adds to the paper position, averaging the entry | Buys more |
| Break up | Closes the position at the live price and pays the date fund back | Sell 25 / 50 / 100% |

Switching to Commit always asks first, and every Commit date shows what you pay, what you get, price impact,
max slippage and how much you'd lose if it drops 30%.

## Features

- **The deck.** Four Passport decks: **Fresh** (new and trending Solana pools), **PQ** (quantum-resistant tokens on Solana), **AI** (AI agent category) and **RWAs** (tokenized real world assets, with premium vs the real asset). Tokens you're already dating don't come back.
- **Four pages per card.** Photo, **Price** (24h chart with high, low, volume), **Safety check** (mint and freeze authority, honeypot, top 10 share, liquidity, GT score, exact values, never guessed) and **Admirers** (holders and who owns how much).
- **Dating tiers.** Coffee, Dinner, Weekend away or custom, with a downside preview before you sign.
- **It's a date.** Stays on screen until you choose: message the token, keep swiping or open the Solscan receipt.
- **Token profile.** Your position (value, P&L, holding, entry), status since you matched (**Still dating**, **Situationship**, **Ghosted**), prompts from live data, last 24h buys vs sells, **Another date** and **Break up**.
- **Talk to the token.** Matches only. An AI persona of the token answers in first person using only live CoinGecko numbers and always admits its red flags.
- **Matches.** New matches, **Dating** and **Exes** (what you made or lost on each).
- **Top Picks.** Six curated tokens a day plus **Trending crushes**.
- **Hall of Flames.** Leaderboard that follows your mode. Flirt ranks date fund growth since your last reset; every pick is provable on-chain.
- **Me and Settings.** Mode, Taste score, **My dates** (date fund and who you're dating). Settings for theme (**System, Dark, Light**), Ghosted alerts, Commit limits, dealbreakers, date fund reset and account.
- **Ghosted alerts.** Push notification when a match dumps 30% since you matched, 20% in an hour, or loses half its liquidity.
- **Seeker perks.** 10 swipes a day to start, plus extra for Seeker Genesis Token holders (Verified Seeker badge) and SKR holders.

---

## How the CoinGecko API is used

All CoinGecko calls go through our backend, so **the API key never ships in the app**. Responses are cached in D1
to stay fast and inside free-tier limits.

| CoinGecko endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/new_pools` | **Solana Fresh** deck: newest pools |
| `GET /onchain/networks/solana/trending_pools` | **Solana Fresh** deck: trending pools, merged with new |
| `GET /onchain/categories/ai-agents/pools` | **AI Tokens** deck (sorted by 24h volume) |
| `GET /rwas/markets`, `GET /rwas/{id}` | **Stocks & RWAs** deck: tokenized assets, issuer, premium vs reference price |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Card flags: mint / freeze authority, honeypot, GT score, holders, dev holdings |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Top 10 holder share flag and the profile's **top admirers** |
| `GET /onchain/networks/solana/tokens/{mint}/top_traders` | **Smart money** verdict (are the most profitable traders still holding) |
| `GET /onchain/networks/solana/tokens/{mint}/trades` | Profile **recent dates** (trades) and the chat's 24h buy / sell context |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Card sparkline and the profile chart |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Finding a token's main pool for its profile |
| `GET /onchain/simple/networks/solana/token_price/{mints}` | Entry price at swipe time, Matches and its P&L header, Taste Score, Ghosted alerts (with liquidity) |
| `GET /coins/markets?category=quantum-resistant`, `GET /coins/list?include_platform=true` | **PQ** deck: quantum-resistant coins that exist on Solana |

The swipe-time price comes from the backend's own CoinGecko lookup, never from the app, so Taste Scores can't be gamed.

## How Solana Mobile is used

- **Seeker Connect.** On a Seeker, "Connect wallet" uses Seeker Connect to go straight to the device's own wallet (double press the side button to approve).
- **Mobile Wallet Adapter.** On any other Android phone, the standard MWA wallet chooser opens, so Phantom, Solflare or the Solana Mobile Fake Wallet all work.
- **Sign In With Solana.** Connect and sign in happen in one prompt. The backend verifies the SIWS signature and issues a session token.
- **Signing on-chain.** `signAndSendTransactions` on an explicit chain: devnet for Flirt dates on the Moonmatch program, mainnet for Jupiter swaps.
- **Our Anchor program** (devnet `6d11ECzTs4nAueug1njiebh5AT17tao4DfDTekE1uuU9`): one `Like` account per wallet and token, so every pick is public, timestamped and impossible to fake. Supports `init_profile`, `like` and `upgrade_to_super`.
- **Seeker Genesis Token** (Token-2022 group member check) for the Verified Seeker badge, and **SKR** holdings for extra daily likes.
- **Phone-native UX.** Gestures and haptics, shake-to-rewind, push notifications with deep links.

---

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Android phone / Seeker"]
    App["Moonmatch app<br/>Expo · React Native"]
    Wallet["Wallet<br/>Seeker · Phantom · Solflare · Fake Wallet"]
  end
  subgraph CF["Cloudflare"]
    Worker["Worker API<br/>Hono"]
    D1[("D1<br/>swipes · cache")]
    AI["Workers AI<br/>token chat"]
    Cron["Cron<br/>Ghosted alerts"]
  end
  CG["CoinGecko API"]
  JUP["Jupiter"]
  SOL["Solana<br/>devnet program · mainnet"]
  Expo["Expo Push"]

  App <-- "Seeker Connect / MWA" --> Wallet
  Wallet -- "signed tx" --> SOL
  App -- "HTTPS + session" --> Worker
  Worker --> D1
  Worker --> CG
  Worker --> JUP
  Worker -- "verify swipes" --> SOL
  Worker --> AI
  Cron --> CG
  Cron --> Expo --> App
```

| Folder | What lives there |
|---|---|
| `app/` | Expo app (scaffolded with `npx solana-mobile@latest create`, template `expo-kit-minimal`) |
| `worker/` | Cloudflare Worker: auth, CoinGecko proxy and cache, decks, swipe verification, swaps, matches, chat, push cron |
| `program/` | Anchor program for on-chain likes (devnet) |
| `shared/` | Types, constants, IDL and pure helpers shared by app and worker |

---

## Proof: real trades on mainnet

These are real Commit dates made through the app with Phantom (sign in, swipe right, pick a size, confirm). Moonmatch asks the wallet to sign and broadcasts the Jupiter swap itself.
Wallet: [`CK48…sqxcW`](https://solscan.io/account/CK48Fz7jF4bRS5bC4ubHw1LcoouyaQZQn7ME218sqxcW)

| When (UTC) | Date | Tokens | Transaction |
|---|---|---|---|
| 2026-12-09 18:21 | Buy **CLAUDIA** | +6.93 CLAUDIA | [Solscan](https://solscan.io/tx/2CmQSEXnG3s5jebFNqs7qmQkGE7XXmSSvqCREATCmTaxA8eJbH9q2KyaeDAZf5ZgTcR5BmmHZNh4Jv153yLWxJQb) |
| 2026-12-09 18:23 | Break up with **CLAUDIA** (sell 100%) | -6.93 CLAUDIA | [Solscan](https://solscan.io/tx/23WQcRbtDby7XnVoXaaGpqoqJmSnwBsMQLPsbL9Bc48rmrwsdCynqHPMZzuzaWdFYJdssHPQz9a3qWsX8RzmKSbb) |
| 2026-12-09 18:24 | Buy **LDR** | +85.59 LDR | [Solscan](https://solscan.io/tx/BbhurCbxjDLAaXGscDaWzwr8RYcMWjS7RYMjmQ6g5dBbi7yLkm1uZRweJgEgKxBg5DLFC7mgTg2qQAXtGTnhTfy) |
| 2026-12-09 18:27 | Buy **LAURA** | +42.49 LAURA | [Solscan](https://solscan.io/tx/4PjpvnQFR5ob3AHmpX5LmcSaDbTdzGTHPaQjhhxDzwSPFKuGGaWz6s9AkHuoSdpumR45LuACr7cRUhJr6TZgn64h) |
| 2026-12-09 18:35 | Buy **STONK** | +0.163 STONK | [Solscan](https://solscan.io/tx/B3vX6nLd5HnYvjJCFsHTE38e9HkuCSimReR7Si6npJoZrPMje9UM8MnsV5uim1dgy6n9QchfrQ7BunfsPfJoAw5) |
| 2026-12-09 18:37 | Buy **ALM** | +11.26 ALM | [Solscan](https://solscan.io/tx/4X7ayCGFhvhojBBYhPZkiXHvRWyt6shbCucSW1UMcMPXjTG5Y3gpXX37gR1QpshrayNGrxqseN5JpkbiJ3Kb6o2v) |

All six are Jupiter swaps paid in SOL, each a few cents (amounts chosen in the app's date-size sheet).

## Judge quick start

1. On an Android phone or emulator, install the **[Moonmatch APK](https://github.com/mdmudassir0143/MoonMatch/releases/latest)**.
2. Install the **Solana Mobile Fake Wallet**: [`fakewallet-v1-debug.apk`](https://github.com/solana-mobile/mobile-wallet-adapter/releases) (or use Phantom / Solflare).
3. Open Moonmatch, tap **Connect wallet**, approve the sign-in in the wallet.
4. Swipe right on any token and pick a date size. **You don't need any SOL**: Flirt mode tops up free devnet SOL, then asks you to approve the date. You land on **It's a date** with a Solscan link to your on-chain record.
5. Open the match: chat with it, try **Another date** and **Break up**, then check Matches, Top Picks, the Hall of Flames and **Me** (try Settings, Theme, Light).

Commit mode (mainnet) needs a wallet with a little SOL and always asks before spending.

---

## Run it yourself

**Requirements:** Node 22+, a CoinGecko API key, a Cloudflare account (free plan works), an Expo account,
a keyed Solana RPC (for example Helius free tier; public RPCs block Cloudflare), and for the program: Rust, Solana CLI and Anchor.

```bash
git clone https://github.com/mdmudassir0143/MoonMatch.git
cd MoonMatch
npm install
```

### 1. Backend (`worker/`)

```bash
cd worker
cp .dev.vars.example .dev.vars        # fill in your keys, never commit this file
npx wrangler d1 create moonmatch       # put the id in wrangler.toml
npx wrangler d1 migrations apply moonmatch --remote
# production secrets
npx wrangler secret put COINGECKO_API_KEY
npx wrangler secret put JWT_SECRET
npx wrangler secret put DEVNET_FAUCET_SECRET_KEY   # base58 or solana-keygen JSON array
npx wrangler secret put DEVNET_RPC_URL
npx wrangler secret put MAINNET_RPC_URL
npx wrangler deploy
npm test                               # 260+ tests
```

See [`worker/.dev.vars.example`](worker/.dev.vars.example) for every variable.

### 2. Program (`program/`)

```bash
cd program
anchor build
anchor test --validator legacy
anchor deploy --provider.cluster devnet
```

### 3. App (`app/`)

```bash
cd app
cp .env.example .env                   # EXPO_PUBLIC_API_URL = your worker URL
npx eas-cli build -p android --profile development   # dev client
npx expo start --dev-client
npx vitest run                         # 400+ tests
```

See [`app/.env.example`](app/.env.example). Only the public backend URL goes in the app, no keys.

---

## Built for

**Long Tail: Seeker Mobile Apps with CoinGecko Data**, a Solana hackathon by Solana Mobile, CoinGecko and Superteam.
Built during the hackathon window starting 2026-12-01.

## Attribution

Data by Coingecko API · [coingecko.com/en/api](https://www.coingecko.com/en/api)

Token chat runs on Cloudflare Workers AI. Swaps route through Jupiter. Wallet connection by Solana Mobile
(Seeker Connect and Mobile Wallet Adapter).

## License

Apache License 2.0. See [LICENSE](LICENSE). The app was scaffolded from Solana Mobile's `expo-kit-minimal` template (Apache 2.0).
