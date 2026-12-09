import { describe, expect, it } from 'vitest';
import { DEFAULT_SPEND, PRACTICE, TIERS, isTier, validateSpendSettings } from '../src';

describe('dating tiers', () => {
  it('Real presets are the $1 / $5 / $25 tiers and still validate', () => {
    expect(DEFAULT_SPEND.presetsUsd).toEqual([1, 5, 25]);
    expect(validateSpendSettings(DEFAULT_SPEND)).toEqual({ ok: true });
  });
  it('Practice bankroll and tiers', () => {
    expect(PRACTICE).toEqual({ bankrollUsd: 1000, tiersUsd: [10, 50, 250] });
    expect(TIERS).toEqual(['coffee', 'dinner', 'weekend']);
  });
  it('isTier accepts the three tiers and custom only', () => {
    for (const t of ['coffee', 'dinner', 'weekend', 'custom']) expect(isTier(t)).toBe(true);
    for (const t of ['lunch', '', null, undefined, 3]) expect(isTier(t)).toBe(false);
  });
});

describe('daily swipe allowance', () => {
  it('base 10, Seeker +10, SKR +25', async () => {
    const { ALLOWANCE } = await import('../src');
    expect(ALLOWANCE).toEqual({ base: 10, skr: 25, seeker: 10, skrThreshold: 100 });
  });
});
