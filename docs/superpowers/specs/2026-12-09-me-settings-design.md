# Naming, Me section, Settings, themes: design

Mockup (binding): `2026-12-09-me-settings-mockup.html`.

## Names (user picked set A; "Roster" replaced)
| Old | New |
|---|---|
| Practice (mode) | Flirt |
| Real (mode) | Commit |
| Portfolio / open dates section | My dates |
| Practice bankroll | Date fund |
| Open dates (list) | Dating now |
| Closed / broken-up dates | Exes |
Everything user-facing uses the new words (deck toggle, warnings, tier sheet, confirm sheets, It's a date, profile, Hall of Flames, tutorial, README later). Code identifiers and API fields (devnet/mainnet, practice, bankroll) stay as they are.

## Me tab (renamed from You)
Order: header (avatar with wallet initials, short address + copy, Verified Seeker / SKR badges, gear button to Settings) → Mode card (Flirt | Commit toggle, one-line explanation; Commit still shows the branded warning every time) → Taste card (score, dates, hit rate) → My dates card (Flirt: Date fund value + % vs $1,000, bar on dates vs free, Dating now list, "See all" opens Matches; Commit: value of real positions + P&L, Dating now list).

## Settings screen (from the gear)
Appearance: Theme System / Dark / Light (persisted, default System). Notifications: Ghosted alerts (existing). Commit (real money): Date sizes, Daily limit, Max slippage (existing spend settings). Swiping: Dealbreakers, Reset date fund to $1,000 (existing branded confirm). Account: Copy wallet address, Disconnect. Footer "Data by CoinGecko · v{version}". Daily Top Picks notification is NOT built (proposal only).

## Themes
Dark (current Cherry) and Light: bg #F6F5F2, surface #FFFFFF, surface2 #EFEEEA, text #121216, muted #6B6B76, brand #E5284A, up #109A62, down #E5284A, crush #4F5FE8, warn #C98A00. Every text/background pair must be readable in both themes (selected toggle segments use a knob colour with its own text colour: dark knob #3A3A44 + #F5F5F7, light knob #FFFFFF + #121216). Status bar style follows the theme.

## Swipes
Daily swipe allowance base becomes 10 (Seeker +10 and SKR +25 bonuses unchanged).
