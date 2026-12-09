export type Network = 'devnet' | 'mainnet';
export const DECK_IDS = ['fresh', 'ai', 'rwa', 'pq'] as const;
export type DeckId = (typeof DECK_IDS)[number];
export const DECK_LABELS: Record<DeckId, string> = { fresh: 'Fresh', ai: 'AI', rwa: 'RWAs', pq: 'PQ' };
export const isDeckId = (v: unknown): v is DeckId => typeof v === 'string' && (DECK_IDS as readonly string[]).includes(v);
export type SwipeKind = 'like' | 'super';

/** Dating tiers ("How serious are you?"): Coffee, Dinner, Weekend away, plus a custom amount. */
export const TIERS = ['coffee', 'dinner', 'weekend'] as const;
export type Tier = 'coffee' | 'dinner' | 'weekend' | 'custom';
export const isTier = (v: unknown): v is Tier =>
  typeof v === 'string' && ((TIERS as readonly string[]).includes(v) || v === 'custom');

export type FlagId =
  | 'mint_authority'
  | 'freeze_authority'
  | 'issuer_controls'
  | 'top10_concentration'
  | 'dev_holding'
  | 'honeypot'
  | 'low_liquidity'
  | 'no_mint_authority'
  | 'healthy_spread'
  | 'gt_score_high'
  | 'bonding_curve';

export interface Flag {
  id: FlagId;
  tone: 'red' | 'green' | 'info';
  label: string;
}

export interface TokenCard {
  mint: string;
  poolAddress: string;
  deck: DeckId;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number | null;
  change24hPct: number | null;
  liquidityUsd: number | null;
  holders: number | null;
  top10Pct: number | null;
  poolCreatedAt: string | null;
  gtScore: number | null;
  /** GeckoTerminal token info, null when not reported (or token info failed). */
  mintAuthority: 'revoked' | 'active' | null;
  freezeAuthority: 'revoked' | 'active' | null;
  honeypot: 'no' | 'yes' | 'unknown' | null;
  /** Pool's 24h volume in USD. */
  volume24hUsd: number | null;
  /** Pool's 24h trade counts and distinct wallets (GeckoTerminal `transactions.h24`). */
  buys24h: number | null;
  sells24h: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
  flags: Flag[];
  rwa: { issuer: string; referencePriceUsd: number; premiumPct: number } | null;
}

export interface DeckPage {
  cards: TokenCard[];
  nextCursor: string | null;
}

export interface Dealbreakers {
  minLiquidityUsd: number;
  maxTop10Pct: number | null;
  hideMintAuthority: boolean;
  hideFreezeAuthority: boolean;
  hideHoneypots: boolean;
  minPoolAgeHours: number;
}

export interface SpendSettings {
  presetsUsd: number[];
  superMultiplier: number;
  dailyCapUsd: number;
  slippageBps: number;
}

export interface MatchRow {
  mint: string;
  symbol: string;
  imageUrl: string | null;
  network: Network;
  deck: DeckId;
  kind: SwipeKind;
  signature: string;
  swipedAt: string;
  entryPriceUsd: number;
  currentPriceUsd: number | null;
  changePct: number | null;
  usdAmount: number | null;
  /** Tier of the date (null on older rows). Practice: the open position's tier. */
  tier?: Tier | null;
  /**
   * Tokens held by the open position (null when there is none or, in Real, when a counted buy did not record its
   * tokens). Practice: the paper position. Real: tokens received since the last full sell, scaled by partial sells.
   */
  qty?: number | null;
  /** Dollars on this date: Practice open cost basis; Real chosen amounts since the last full sell, scaled by partial sells. */
  investedUsd?: number | null;
}

/** Why a date ended: a Flirt break up, a Flirt date fund reset (no credit), or a Commit full sell. */
export type ExReason = 'breakup' | 'reset' | 'sold';

/** One closed date (an "ex"): a closed position period of the wallet on one network. */
export interface ExRow {
  mint: string;
  symbol: string;
  imageUrl: string | null;
  tier: Tier | null;
  /** Dollars put on the date in that period; null when no amount was recorded. */
  investedUsd: number | null;
  /**
   * Realized P&L in dollars: Flirt qty x exit price - cost; Commit sell proceeds - chosen amounts.
   * null when it is not known (a reset closes without credit, or nothing was recorded). Never guessed.
   */
  realizedPnlUsd: number | null;
  realizedPnlPct: number | null;
  /** ISO time the period closed. */
  closedAt: string;
  reason: ExReason;
}

/** GET /matches. `exes` is newest first, at most 30 (older workers omit it). */
export interface MatchesResponse {
  matches: MatchRow[];
  exes: ExRow[];
}

/** One open Practice (paper) position. */
export interface PracticePosition {
  mint: string;
  symbol: string;
  imageUrl: string | null;
  tier: Tier | null;
  investedUsd: number;
  qty: number;
  /** Average entry (investedUsd / qty). */
  entryPriceUsd: number;
  currentPriceUsd: number | null;
  valueUsd: number | null;
  pnlUsd: number | null;
  pnlPct: number | null;
  /** ISO time the position was opened (first date of this position). */
  openedAt: string;
}

/** The wallet's Practice bankroll for the current run (since the last reset). */
export interface Bankroll {
  cashUsd: number;
  /** cash + open positions at live prices (a position without a price counts at its cost). */
  valueUsd: number;
  startUsd: 1000;
  /** valueUsd vs startUsd, percent with 2 decimals. */
  changePct: number;
  onDatesUsd: number;
  /** ISO time of the last reset; null when the bankroll was never reset. */
  runStartedAt: string | null;
  open: PracticePosition[];
}

export interface LeaderRow {
  wallet: string;
  score: number;
  hitRate: number;
  picks: number;
  verifiedSeeker: boolean;
  skrHolder: boolean;
}

export interface Me {
  wallet: string;
  verifiedSeeker: boolean;
  skrHolder: boolean;
  dailyAllowance: number;
  rightSwipesUsedToday: number;
  /** Real dollars spent today (UTC), as the daily spend cap counts them. */
  spentTodayUsd?: number;
  spend: SpendSettings;
  alertsEnabled: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface PicksResponse {
  picks: TokenCard[];
  /** Unix ms of the next 00:00 UTC, when the picks are re-chosen. */
  refreshesAt: number;
}

export interface TrendingRow {
  mint: string;
  symbol: string;
  imageUrl: string | null;
  /** Distinct wallets that liked this mint in the last 24h (admirers). */
  likes24h: number;
}

/** One of a wallet's public picks (Hall of Flames). */
export interface WalletDate {
  mint: string;
  symbol: string;
  imageUrl: string | null;
  kind: SwipeKind;
  swipedAt: string;
  entryPriceUsd: number;
  currentPriceUsd: number | null;
  changePct: number | null;
  tier?: Tier | null;
}

export interface WalletDatesResponse {
  wallet: string;
  dates: WalletDate[];
}
