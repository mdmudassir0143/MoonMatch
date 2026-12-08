// Minimal CoinGecko Onchain (GeckoTerminal) response shapes, JSON:API style.
// Numeric values are strings in the API unless noted.

export interface JsonApiResource<A, R = unknown> {
  id: string;
  type: string;
  attributes: A;
  relationships?: R;
}
export interface JsonApiList<A, I = unknown> {
  data: JsonApiResource<A, PoolRelationships>[];
  included?: JsonApiResource<I>[];
  meta?: { next_cursor?: string | null };
}
export interface JsonApiOne<A> {
  data: JsonApiResource<A>;
}

export interface Ref {
  data: { id: string; type: string };
}
export interface PoolRelationships {
  base_token?: Ref;
  quote_token?: Ref;
  dex?: Ref;
}

export type Windowed = Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', string>;

export interface PoolAttributes {
  address: string;
  name: string;
  pool_created_at: string | null;
  base_token_price_usd: string | null;
  quote_token_price_usd: string | null;
  fdv_usd: string | null;
  market_cap_usd: string | null;
  reserve_in_usd: string | null;
  price_change_percentage: Partial<Windowed>;
  volume_usd: Partial<Windowed>;
  transactions: Partial<Record<keyof Windowed, { buys: number; sells: number; buyers: number; sellers: number }>>;
}

export interface TokenAttributes {
  address: string;
  name: string;
  symbol: string;
  decimals?: number;
  image_url?: string | null;
  coingecko_coin_id?: string | null;
  websites?: string[];
  twitter_handle?: string | null;
  telegram_handle?: string | null;
  discord_url?: string | null;
  description?: string | null;
  gt_score?: number | null;
  gt_verified?: boolean;
  categories?: string[];
  gt_category_ids?: string[];
  holders?: {
    count?: number;
    distribution_percentage?: Record<string, string>;
    last_updated?: string;
  };
  mint_authority?: string | null;
  freeze_authority?: string | null;
  is_honeypot?: boolean | string | null;
  developer_address?: string | null;
  developer_holding_percentage?: string | null;
  launchpad_details?: {
    graduation_percentage?: number;
    completed?: boolean;
    completed_at?: string | null;
    migrated_destination_pool_address?: string | null;
  } | null;
}

export type PoolsResponse = JsonApiList<PoolAttributes, TokenAttributes | Record<string, unknown>>;
export type TokenInfoResponse = JsonApiOne<TokenAttributes>;

export interface Holder {
  rank: number;
  address: string;
  label: string | null;
  amount: string;
  percentage: string;
  value: string | null;
  average_buy_price_usd: string | null;
  total_buy_count: number | null;
  total_sell_count: number | null;
  unrealized_pnl_usd: string | null;
  unrealized_pnl_percentage: string | null;
  realized_pnl_usd: string | null;
  realized_pnl_percentage: string | null;
  explorer_url: string;
}
export type TopHoldersResponse = JsonApiOne<{ last_updated_at: string; holders: Holder[] }>;

export type OhlcvRow = [timestamp: number, open: number, high: number, low: number, close: number, volume: number];
export type OhlcvResponse = JsonApiOne<{ ohlcv_list: OhlcvRow[] }>;
export type OhlcvTimeframe = 'day' | 'hour' | 'minute';

export interface Trade {
  pool_address: string;
  pool_dex: string;
  block_number: number;
  tx_hash: string;
  tx_from_address: string;
  from_token_amount: string;
  to_token_amount: string;
  price_from_in_usd: string;
  price_to_in_usd: string;
  block_timestamp: string;
  kind: 'buy' | 'sell';
  volume_in_usd: string;
  from_token_address: string;
  to_token_address: string;
  is_anomalous: boolean;
}
export type TradesResponse = {
  data: JsonApiResource<Trade>[];
  meta?: { next_cursor: string | null };
};

export interface TopTrader {
  address: string;
  name: string | null;
  label: string | null;
  type: string | null;
  realized_pnl_usd: string | null;
  unrealized_pnl_usd: string | null;
  token_balance: string | null;
  average_buy_price_usd: string | null;
  average_sell_price_usd: string | null;
  total_buy_count: number;
  total_sell_count: number;
  total_buy_usd: string | null;
  total_sell_usd: string | null;
  explorer_url: string;
}
export type TopTradersResponse = JsonApiOne<{ traders: TopTrader[] }>;

export type TokenPricesResponse = JsonApiOne<{
  token_prices: Record<string, string>;
  market_cap_usd?: Record<string, string>;
  h24_volume_usd?: Record<string, string>;
  h24_price_change_percentage?: Record<string, string>;
  total_reserve_in_usd?: Record<string, string>;
}>;

export interface OnchainCategory {
  name: string;
  description?: string | null;
  volume_change_percentage?: Record<string, string>;
  reserve_in_usd?: string | null;
  fdv_usd?: string | null;
  h24_volume_usd?: string | null;
  h24_tx_count?: number | null;
}
export type CategoriesResponse = { data: JsonApiResource<OnchainCategory>[] };

export interface RwaMarket {
  id?: string;
  name?: string;
  symbol?: string;
  asset_type?: string;
  image?: string | { large?: string; small?: string; thumb?: string };
  tokenized_market_data?: { current_price?: number | null; [k: string]: unknown };
  tokens?: RwaToken[];
  [k: string]: unknown;
}
export interface RwaToken {
  id: string;
  symbol?: string;
  name?: string;
  platforms?: Record<string, string>;
  issuer_details?: { id?: string; name?: string };
}
// /rwas/markets returns a bare array; /rwas/{id} returns the object itself.
export type RwaMarketsResponse = RwaMarket[] | { data: RwaMarket[] };
export type RwaByIdResponse = RwaMarket & { data?: RwaMarket };

/** /coins/markets row (only the id is used). */
export interface CoinMarket {
  id: string;
  symbol?: string;
  name?: string;
}
/** /coins/list?include_platform=true row. */
export interface CoinListEntry {
  id: string;
  symbol?: string;
  name?: string;
  platforms?: Record<string, string | null>;
}

export interface WalletTokenStat {
  network: string;
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  realized_pnl_usd: string | null;
  unrealized_pnl_usd: string | null;
  average_buy_price_usd: string | null;
  average_sell_price_usd: string | null;
  total_buy_count: number;
  total_sell_count: number;
  total_buy_usd: string | null;
  total_sell_usd: string | null;
}
export type WalletPnlResponse = JsonApiOne<{
  wallet_address: string;
  total_realized_pnl_usd: string | null;
  total_unrealized_pnl_usd: string | null;
  total_tokens: number;
  networks: { network: string; realized_pnl_usd: string; unrealized_pnl_usd: string; tokens: number }[];
  token_stats: WalletTokenStat[];
}>;
