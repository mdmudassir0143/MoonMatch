import { describe, expect, it } from 'vitest';
import type { Dealbreakers, TokenCard } from '@moonmatch/shared';
import { computeFlags, toFlagInput, type FlagInput } from '../src/deck/flags';
import { passesDealbreakers } from '../src/deck/filters';
import type { PoolAttributes, TokenInfoResponse, TopHoldersResponse } from '../src/coingecko/types';
import clean from './fixtures/token-info-clean.json';
import risky from './fixtures/token-info-risky.json';
import holders from './fixtures/top-holders-with-pool.json';

const nul: FlagInput = {
  mintAuthority: null, freezeAuthority: null, isHoneypot: null, top10PctExLp: null,
  devHoldingPct: null, liquidityUsd: null, gtScore: null, onBondingCurve: false, isRwa: false,
};
const f = (o: Partial<FlagInput>) => computeFlags({ ...nul, ...o });
const one = (o: Partial<FlagInput>) => f(o).map((x) => [x.id, x.tone, x.label]);

describe('computeFlags', () => {
  it('all-null input yields no flags', () => expect(f({})).toEqual([]));
  it('mint yes', () => expect(one({ mintAuthority: 'yes' })).toEqual([['mint_authority', 'red', 'Dev can still mint']]));
  it('freeze yes', () => expect(one({ freezeAuthority: 'yes' })).toEqual([['freeze_authority', 'red', 'Can freeze your tokens']]));
  it('RWA with mint yes -> issuer controls only', () =>
    expect(one({ mintAuthority: 'yes', isRwa: true })).toEqual([['issuer_controls', 'info', 'Issuer controls']]));
  it('RWA freeze yes -> single issuer controls', () =>
    expect(one({ mintAuthority: 'yes', freezeAuthority: 'yes', isRwa: true })).toEqual([['issuer_controls', 'info', 'Issuer controls']]));
  it('top10 > 50 red, rounded', () =>
    expect(one({ top10PctExLp: 50.6 })).toEqual([['top10_concentration', 'red', 'Top 10 wallets hold 51%']]));
  it('top10 = 50 no flag', () => expect(f({ top10PctExLp: 50 })).toEqual([]));
  it('dev > 5', () => expect(one({ devHoldingPct: 10.72 })).toEqual([['dev_holding', 'red', 'Dev still holds 11%']]));
  it('dev = 5 no flag', () => expect(f({ devHoldingPct: 5 })).toEqual([]));
  it('honeypot', () => expect(one({ isHoneypot: 'yes' })).toEqual([['honeypot', 'red', 'Possible honeypot']]));
  it('low liquidity', () => expect(one({ liquidityUsd: 9999 })).toEqual([['low_liquidity', 'red', 'Liquidity under $10k']]));
  it('liquidity 10000 no flag', () => expect(f({ liquidityUsd: 10000 })).toEqual([]));
  it('mint no', () => expect(one({ mintAuthority: 'no' })).toEqual([['no_mint_authority', 'green', 'No mint authority']]));
  it('top10 <= 30 green', () => expect(one({ top10PctExLp: 30 })).toEqual([['healthy_spread', 'green', 'Healthy holder spread']]));
  it('top10 between 30 and 50 none', () => expect(f({ top10PctExLp: 40 })).toEqual([]));
  it('gt >= 70', () => expect(one({ gtScore: 70.4 })).toEqual([['gt_score_high', 'green', 'GT Score 70']]));
  it('gt < 70 none', () => expect(f({ gtScore: 69 })).toEqual([]));
  it('bonding curve', () => expect(one({ onBondingCurve: true })).toEqual([['bonding_curve', 'info', 'Still on bonding curve']]));
  it('orders red, info, green', () => {
    const ids = f({
      mintAuthority: 'no', gtScore: 90, onBondingCurve: true, top10PctExLp: 60,
      devHoldingPct: 9, isHoneypot: 'yes', liquidityUsd: 100,
    }).map((x) => x.id);
    expect(ids).toEqual(['top10_concentration', 'dev_holding', 'honeypot', 'low_liquidity', 'bonding_curve', 'no_mint_authority', 'gt_score_high']);
  });
});

describe('toFlagInput', () => {
  const pool = { address: 'POOLADDR', reserve_in_usd: '12345' } as PoolAttributes;
  it('excludes pool address and labelled LP holders from top10', () => {
    const i = toFlagInput(clean as TokenInfoResponse, holders as TopHoldersResponse, pool, false);
    expect(i.top10PctExLp).toBe(35);
  });
  const mk = (hs: { address: string; label?: string | null; percentage: string | undefined }[]) =>
    ({ data: { attributes: { holders: hs.map((h, n) => ({ rank: n + 1, label: null, ...h })) } } }) as unknown as TopHoldersResponse;
  const t10 = (h: TopHoldersResponse) => toFlagInput(clean as TokenInfoResponse, h, pool, false);
  it('empty holders -> null, no healthy_spread', () => {
    const i = t10(mk([]));
    expect(i.top10PctExLp).toBeNull();
    expect(computeFlags(i).map((x) => x.id)).not.toContain('healthy_spread');
  });
  it('all holders LP -> null', () =>
    expect(t10(mk([{ address: 'POOLADDR', percentage: '50' }, { address: 'z', label: 'AMM pool', percentage: '5' }])).top10PctExLp).toBeNull());
  it('unparseable percentage -> null', () =>
    expect(t10(mk([{ address: 'a', percentage: '10' }, { address: 'b', percentage: undefined }])).top10PctExLp).toBeNull());
  it('Hammer label is not LP', () =>
    expect(t10(mk([{ address: 'a', label: 'Hammer', percentage: '10' }])).top10PctExLp).toBe(10));
  it('falls back to null without holders', () => {
    expect(toFlagInput(clean as TokenInfoResponse, null, pool, false).top10PctExLp).toBeNull();
  });
  it('maps clean fixture', () => {
    expect(toFlagInput(clean as TokenInfoResponse, null, pool, false)).toMatchObject({
      mintAuthority: 'no', freezeAuthority: 'no', isHoneypot: 'no', devHoldingPct: 1.2,
      liquidityUsd: 12345, gtScore: 81.25, onBondingCurve: false, isRwa: false,
    });
  });
  it('maps risky fixture (boolean honeypot, bonding curve)', () => {
    expect(toFlagInput(risky as TokenInfoResponse, null, pool, true)).toMatchObject({
      mintAuthority: 'yes', freezeAuthority: 'yes', isHoneypot: 'yes', devHoldingPct: 10.72,
      onBondingCurve: true, isRwa: true,
    });
  });
});

const card = (o: Partial<TokenCard> = {}): TokenCard => ({
  mint: 'm', poolAddress: 'p', deck: 'fresh', symbol: 'S', name: 'N', imageUrl: null, priceUsd: 1,
  change24hPct: 0, liquidityUsd: 50000, holders: 1, top10Pct: 20, poolCreatedAt: '2026-01-01T00:00:00Z',
  gtScore: null, mintAuthority: null, freezeAuthority: null, honeypot: null, volume24hUsd: null, buys24h: null, sells24h: null, buyers24h: null, sellers24h: null, flags: [], rwa: null, ...o,
});
const d0: Dealbreakers = {
  minLiquidityUsd: 0, maxTop10Pct: null, hideMintAuthority: false, hideFreezeAuthority: false,
  hideHoneypots: false, minPoolAgeHours: 0,
};
const now = new Date('2026-01-01T10:00:00Z');
const flag = (id: 'mint_authority' | 'freeze_authority' | 'honeypot') => [{ id, tone: 'red' as const, label: 'x' }];

describe('passesDealbreakers', () => {
  it('defaults pass', () => expect(passesDealbreakers(card({ liquidityUsd: null, top10Pct: null, poolCreatedAt: null }), d0, now)).toBe(true));
  it('min liquidity', () => {
    expect(passesDealbreakers(card({ liquidityUsd: 100 }), { ...d0, minLiquidityUsd: 1000 }, now)).toBe(false);
    expect(passesDealbreakers(card({ liquidityUsd: 1000 }), { ...d0, minLiquidityUsd: 1000 }, now)).toBe(true);
  });
  it('null liquidity fails when min > 0', () =>
    expect(passesDealbreakers(card({ liquidityUsd: null }), { ...d0, minLiquidityUsd: 1 }, now)).toBe(false));
  it('max top10', () => {
    expect(passesDealbreakers(card({ top10Pct: 60 }), { ...d0, maxTop10Pct: 50 }, now)).toBe(false);
    expect(passesDealbreakers(card({ top10Pct: 50 }), { ...d0, maxTop10Pct: 50 }, now)).toBe(true);
  });
  it('null top10 passes', () => expect(passesDealbreakers(card({ top10Pct: null }), { ...d0, maxTop10Pct: 10 }, now)).toBe(true));
  it('hide mint', () => {
    expect(passesDealbreakers(card({ flags: flag('mint_authority') }), { ...d0, hideMintAuthority: true }, now)).toBe(false);
    expect(passesDealbreakers(card({ flags: flag('mint_authority') }), d0, now)).toBe(true);
  });
  it('hide freeze', () =>
    expect(passesDealbreakers(card({ flags: flag('freeze_authority') }), { ...d0, hideFreezeAuthority: true }, now)).toBe(false));
  it('hide honeypots', () =>
    expect(passesDealbreakers(card({ flags: flag('honeypot') }), { ...d0, hideHoneypots: true }, now)).toBe(false));
  it('min pool age', () => {
    expect(passesDealbreakers(card({ poolCreatedAt: '2026-01-01T09:00:00Z' }), { ...d0, minPoolAgeHours: 2 }, now)).toBe(false);
    expect(passesDealbreakers(card({ poolCreatedAt: '2026-01-01T08:00:00Z' }), { ...d0, minPoolAgeHours: 2 }, now)).toBe(true);
  });
  it('null poolCreatedAt fails when minPoolAgeHours > 0', () =>
    expect(passesDealbreakers(card({ poolCreatedAt: null }), { ...d0, minPoolAgeHours: 1 }, now)).toBe(false));
});
