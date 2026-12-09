import { describe, it, expect } from 'vitest';
import { validateSpendSettings, buyUsd, DEFAULT_SPEND } from '../src';

describe('validateSpendSettings', () => {
  it('accepts defaults', () => {
    expect(validateSpendSettings(DEFAULT_SPEND)).toEqual({ ok: true });
  });
  it('rejects a preset above the per-buy max', () => {
    const r = validateSpendSettings({ ...DEFAULT_SPEND, presetsUsd: [1, 5, 60] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('50');
  });
  it('does not cap preset x Crush multiplier (the tier flow no longer multiplies Crushes)', () => {
    expect(validateSpendSettings({ ...DEFAULT_SPEND, presetsUsd: [25], superMultiplier: 3 })).toEqual({ ok: true });
  });
  it('rejects daily cap above max', () => {
    expect(validateSpendSettings({ ...DEFAULT_SPEND, dailyCapUsd: 501 }).ok).toBe(false);
  });
  it('rejects slippage out of range', () => {
    expect(validateSpendSettings({ ...DEFAULT_SPEND, slippageBps: 50 }).ok).toBe(false);
    expect(validateSpendSettings({ ...DEFAULT_SPEND, slippageBps: 1001 }).ok).toBe(false);
  });
});

describe('buyUsd', () => {
  it('multiplies for super', () => {
    expect(buyUsd(5, 'super', DEFAULT_SPEND)).toBe(15);
    expect(buyUsd(5, 'like', DEFAULT_SPEND)).toBe(5);
  });
});

describe('validateSpendSettings non-finite', () => {
  it('rejects NaN / Infinity / non-numbers', () => {
    expect(validateSpendSettings({ ...DEFAULT_SPEND, slippageBps: NaN }).ok).toBe(false);
    expect(validateSpendSettings({ ...DEFAULT_SPEND, dailyCapUsd: Infinity }).ok).toBe(false);
    expect(validateSpendSettings({ ...DEFAULT_SPEND, superMultiplier: Infinity }).ok).toBe(false);
    expect(validateSpendSettings({ ...DEFAULT_SPEND, presetsUsd: [NaN] }).ok).toBe(false);
    expect(validateSpendSettings({ ...DEFAULT_SPEND, slippageBps: '500' as unknown as number }).ok).toBe(false);
    expect(validateSpendSettings({ ...DEFAULT_SPEND, presetsUsd: 'x' as unknown as number[] }).ok).toBe(false);
  });
});

describe('deck ids', () => {
  it('lists every deck including pq, and validates ids', async () => {
    const { DECK_IDS, DECK_LABELS, isDeckId } = await import('../src/types');
    expect(DECK_IDS).toEqual(['fresh', 'ai', 'rwa', 'pq']);
    expect(DECK_LABELS.pq).toBe('PQ');
    expect(isDeckId('pq')).toBe(true);
    expect(isDeckId('nope')).toBe(false);
    expect(isDeckId(undefined)).toBe(false);
  });
});
