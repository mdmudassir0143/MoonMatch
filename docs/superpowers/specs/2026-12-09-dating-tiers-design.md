# Dating tiers and positions: design

Approved mockups (binding): `2026-12-09-date-flow-real-mockup.html` (Real, 7 steps) and `2026-12-09-date-flow-practice-mockup.html` (Practice, 7 steps).

## Why
A right swipe is the real game: you are choosing how much to put on a token. Today Real buys a fixed preset and Practice records a like with no size, so neither tells the story of opening a position. The user chose fixed dating tiers (over % of budget, risk-aware sizing, etc.) and accepts one extra step after the swipe.

## What
- Right swipe (and Crush) opens **"How serious are you?"**: Coffee, Dinner, Weekend away, Custom. Last choice pre-selected; Crush pre-selects Weekend away. "Not now, just pass" cancels (card returns, nothing recorded).
- Custom: keypad + quick picks, capped by the per-buy cap of the mode.
- **Real:** tiers $1 / $5 / $25 (from `spend.presetsUsd`, default becomes `[1, 5, 25]`; the Crush multiplier no longer applies in the tier flow), custom up to `SPEND_LIMITS.maxPerBuyUsd` ($50), daily cap unchanged. Then the existing confirm sheet, reworded: You pay, You get, Price impact, Max slippage, "If it drops 30%" in dollars, "Confirm in wallet". Then the pending checklist and **It's a date** screen with Your position (invested, holding, entry).
- **Practice:** a **$1,000 practice bankroll** per wallet. Tiers $10 / $50 / $250, custom up to the free cash. Confirm sheet: From bankroll, You'd hold, At price (live), If it drops 30%, Network fee Free (devnet), button "Sign to save the date", note about the free devnet record. The existing devnet like transaction is the proof of the first date with a token; the paper position (amount, quantity, entry price at the live price) is stored server side. Match screen shows the paper position and Bankroll left.
- **Token profile (matched):** a Position block (value now, P&L $ and %, holding, entry, tier and age; "Paper" tag in Practice), plus buttons **Another date** (opens the tier sheet again and adds to the position at the current price, averaging entry), **Break up** (Real: existing sell picker; Practice: closes the paper position at the live price and returns its value to the bankroll, match hidden as today) and **Message**.
- **You tab (Practice):** bankroll card (total value, all-time % vs $1,000, bar of on dates vs free, open dates with %), and "Reset bankroll to $1,000" (branded confirm dialog).
- **Hall of Flames, Practice:** ranks bankroll % growth of the current run (since the last reset), wallets with at least `TASTE.minPicks` dates in that run. Real leaderboard unchanged.
- Dating vocabulary: "Go on a $5 date", "Dinner with PAXG", "It's a date", "Practice dinner · 2 days ago".

## Rulings (my calls)
- Practice "Another date" and re-dating after a break up do not need a new on-chain transaction (the devnet like PDA is one per token per wallet); the first date's like stays the proof.
- Reset closes all open paper positions without crediting them and starts a new run; old on-chain likes stay as history.
- Practice cash is never allowed below zero (server enforces atomically).
- The existing allowance (daily swipe count) still applies to first dates only.
