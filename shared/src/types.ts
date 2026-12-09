export type Network = 'devnet' | 'mainnet';
export const DECK_IDS = ['fresh', 'ai', 'rwa', 'pq'] as const;
export type DeckId = (typeof DECK_IDS)[number];
export const DECK_LABELS: Record<DeckId, string> = { fresh: 'Fresh', ai: 'AI', rwa: 'RWAs', pq: 'PQ' };
export const isDeckId = (v: unknown): v is DeckId => typeof v === 'string' && (DECK_IDS as readonly string[]).includes(v);
export type SwipeKind = 'like' | 'super';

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
}

export interface WalletDatesResponse {
  wallet: string;
  dates: WalletDate[];
}
