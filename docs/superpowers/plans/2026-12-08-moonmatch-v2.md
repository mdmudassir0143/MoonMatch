# Moonmatch v2 Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Tinder-faithful redesign of the Moonmatch app (Cherry palette, Bricolage/Inter, Phosphor Bold, dating vocabulary) plus the backend pieces it needs (chat gating, unmatch, Top Picks, Trending crushes).

**Architecture:** Restyle and restructure the existing Expo app screens around a shared theme + copy module; add four small Worker routes; keep all v1 logic (swipe commit guard, swaps, pending queue, push) intact.

**Tech Stack:** Expo/React Native (expo-router, Reanimated, Gesture Handler), phosphor-react-native, @expo-google-fonts; Cloudflare Worker (Hono, D1).

**Spec:** `docs/superpowers/specs/2026-12-08-moonmatch-v2-design.md` + mockups `docs/superpowers/specs/2026-12-08-moonmatch-v2-mockups.html` (binding for layout, copy, icons).

## Global Constraints
- Colours exactly: ink `#0F0F11`, surface `#18181C`, surface-2 `#232329`, line `#2C2C33`, text `#F5F5F7`, muted `#8E8E98`, brand `#FF3B5C`, up `#3DDC97`, down `#FF3B5C`, crush `#7C8CFF`, warn `#FFC145`. **No gradients.**
- Fonts: Bricolage Grotesque 800 (display), Inter 400/500/600/700 (UI), JetBrains Mono 500 (addresses/prices in receipts).
- Icons: `phosphor-react-native`, `weight="bold"`; Like button heart `weight="fill"`. No emoji in UI chrome.
- Attribution component: "Data by" + CoinGecko logo + "CoinGecko", tappable → https://www.coingecko.com/en/api.
- Copy from the spec's Vocabulary section verbatim (Pass, Like, Crush, Rewind, It's a Match, Message, Break up, Admirers, Dates, Hall of Flames, Top Picks, Trending crushes, Still dating, Situationship, Ghosted).
- All existing app (196) and worker (224) tests keep passing; app `npx tsc --noEmit` clean; `npx expo export --platform android` succeeds.
- Commit messages end with a blank line then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. A token already matched never shows Pass/Like/Crush on its profile and never re-signs a like.
2. Chat is unreachable for unmatched tokens (UI) and refused by the Worker (403 not_matched).
3. The Match screen never auto-dismisses; Solscan + Message are always tappable.
4. The pending overlay always clears (success, rejection, failure, unmount) — no stuck card.
5. Missing token data (null price/image/holders) renders `n/a`/placeholders on every redesigned screen without crashing.

---

### Task 26: Worker — chat gating, unmatch, Top Picks, Trending crushes
**Files:** Create `worker/migrations/0005_swipe_hidden.sql`, `worker/src/picks/{routes.ts,select.ts}`, `worker/test/picks.test.ts`; Modify `worker/src/chat/routes.ts`, `worker/src/matches/routes.ts`, `worker/src/push/cron.ts`, `worker/src/index.ts`, shared types (`PicksResponse`, `TrendingRow`).
**Interfaces:** `POST /token/:mint/chat` 403 `not_matched`; `POST /matches/:mint/unmatch {network:'devnet'}` → `{ok:true}` (400 for mainnet); `GET /picks` → `{picks: TokenCard[], refreshesAt}`; `GET /trending?network=` → `{rows:[{mint,symbol,imageUrl,likes24h}]}`; `selectTopPicks(cards: TokenCard[]): TokenCard[]` pure (no red-tone flags, gtScore desc then liquidity desc, ≤3 per deck, 6 max).
- [ ] Tests first: chat 403 when no swipe; 200 when a like exists; hidden rows excluded from /matches, leaderboard, chat gating, ghost cron; unmatch on mainnet → 400; selectTopPicks rules; /picks cached until next UTC midnight (second call makes no upstream fetch); /trending counts only last-24h non-sell non-hidden rows, top 10.
- [ ] Implement; D1 query budget: /picks cold ≤ 40 queries (assert with the existing counting helper).
- [ ] Commit `feat(worker): chat gating, practice unmatch, top picks and trending crushes`.

### Task 27: App foundation — theme, fonts, icons, copy, attribution, 5-tab nav
**Files:** Modify `app/src/theme.ts`, `app/app/_layout.tsx`, `app/app/(tabs)/_layout.tsx`, `app/src/components/Attribution.tsx`; Create `app/src/copy.ts`, `app/src/components/{Icon.tsx,Button.tsx,Chip.tsx,Avatar.tsx,Segmented.tsx}`, `app/app/(tabs)/picks.tsx` (placeholder), tests.
**Interfaces:** `theme` (colors per constraints, `fonts.display|ui|uiBold|mono`, spacing, radii); `copy` (all vocabulary strings + `relationshipStatus(changePct: number|null): 'Still dating'|'Situationship'|'Ghosted'|null`); `<Attribution/>` as specified; tabs order Deck · Top Picks · Matches · Hall of Flames · You.
- [ ] Tests: relationshipStatus thresholds (0 → Still dating, −0.1 → Situationship, −30 → Ghosted, null → null); Attribution renders "Data by" + "CoinGecko" and links to the API page; tab layout lists the five routes in order.
- [ ] Install `phosphor-react-native`, `@expo-google-fonts/{bricolage-grotesque,inter,jetbrains-mono}`, `expo-font` via `npx expo install`; gate splash on fonts.
- [ ] Restyle existing shared components (Toast, MainnetOnly, NetworkToggle, ConfirmSheet) to the theme.
- [ ] Commit `feat(app): Cherry theme, fonts, Phosphor icons, dating copy and 5-tab nav`.

### Task 28: Deck redesign + pending overlay + persistent Match screen
**Files:** Modify `app/src/deck/{SwipeDeck.tsx,TokenCard.tsx,FlagChip.tsx,MatchOverlay.tsx,matchOverlayStore.ts,useSwipeActions.ts}`, `app/src/swap/useSwap.ts`, `app/app/(tabs)/index.tsx`; Create `app/src/deck/{swipeProgress.ts,PendingOverlay.tsx,PhotoPager.tsx,FiltersSheet.tsx}`, tests.
**Interfaces:** `swipeProgress` store `{ mint: string|null; step: 'topping_up'|'quote'|'awaiting_signature'|'confirming'|null; start(mint), set(step), clear() }`; card pager pages logo/chart/flags/admirers; chips = best green, worst red, liquidity (max 3); stamps LIKE/NOPE/CRUSH; Match screen persistent with Message / Keep swiping / Solscan / Share.
- [ ] Tests: progress store transitions + always cleared on outcome (success/return/throw); chip selection rule; Match screen has no auto-dismiss timer and exposes Message + Solscan; matched tokens skipped/marked in the deck.
- [ ] Commit `feat(app): Tinder deck, swipe progress overlay and persistent Match screen`.

### Task 29: Token profile (matched / not matched), matches store, Break up, chat gating UI
**Files:** Modify `app/app/token/[mint].tsx`, `app/app/chat/[mint].tsx`; Create `app/src/matches/{matchesStore.ts,prompts.ts}`, tests; extend `app/src/api/client.ts` (`unmatch`, `picks`, `trending`, 403 `not_matched`).
**Interfaces:** `matchesStore` `{ byMint: Record<string, MatchInfo>; load(network); isMatched(mint) }`; `buildPrompts(card, smartMoney, holders): {title, body, tone}[]` pure.
- [ ] Tests: prompts from flags/smart money/holders incl. nulls; profile shows Pass/Crush/Like only when not matched and Message/Break up only when matched; Break up on Practice calls unmatch then removes from store; on Real opens the sell picker; chat screen redirects/blocks when not matched and handles 403 not_matched.
- [ ] Commit `feat(app): dating-profile token screen, break up, matched-only chat`.

### Task 30: Tabs — Top Picks, Matches, Hall of Flames, You; Welcome + Tutorial
**Files:** `app/app/(tabs)/{picks,matches,leaderboard,profile}.tsx`, `app/app/onboarding.tsx`, Create `app/app/tutorial.tsx`, store flag `tutorialSeen`, tests.
- [ ] Tests: Top Picks renders 6 + trending list, empty/error states; Matches splits "New matches" (no chat yet) vs "Messages", status labels, deep link highlight still works; Hall of Flames pins own row; You tab shows Taste Score / hit rate / likes left and Mode switch with the Real acknowledgement; tutorial shown once after first sign-in and skippable.
- [ ] Commit `feat(app): top picks, matches, hall of flames, you tab, welcome and tutorial`.
