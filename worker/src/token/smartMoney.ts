import type { TopTrader } from '../coingecko/types';

export interface SmartMoney {
  verdict: 'in' | 'split' | 'exited' | 'unknown';
  provenIn: number;
  provenTotal: number;
  label: string;
}

const BOT_TRADE_COUNT = 300;
const MM_BALANCE_RATIO = 0.05;
const TOP_N = 3;

const num = (v: string | null | undefined): number => {
  const n = v == null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : 0;
};

function isBotOrMarketMaker(t: TopTrader): boolean {
  if ((t.total_buy_count ?? 0) + (t.total_sell_count ?? 0) > BOT_TRADE_COUNT) return true;
  const buy = num(t.total_buy_usd);
  const sell = num(t.total_sell_usd);
  const max = Math.max(buy, sell);
  return buy > 0 && sell > 0 && Math.abs(buy - sell) / max < MM_BALANCE_RATIO;
}

export function smartMoneyVerdict(traders: TopTrader[]): SmartMoney {
  const proven = traders
    .filter((t) => !isBotOrMarketMaker(t) && num(t.realized_pnl_usd) > 0)
    .sort((a, b) => num(b.realized_pnl_usd) - num(a.realized_pnl_usd))
    .slice(0, TOP_N);
  const total = proven.length;
  const stillIn = proven.filter((t) => num(t.token_balance) > 0).length;
  if (total === 0) return { verdict: 'unknown', provenIn: 0, provenTotal: 0, label: 'Not enough trader history' };
  if (stillIn === total) return { verdict: 'in', provenIn: stillIn, provenTotal: total, label: 'Smart money still in' };
  if (stillIn === 0) return { verdict: 'exited', provenIn: 0, provenTotal: total, label: 'Smart money exited' };
  return { verdict: 'split', provenIn: stillIn, provenTotal: total, label: `Smart money split: ${stillIn} of ${total} still in` };
}
