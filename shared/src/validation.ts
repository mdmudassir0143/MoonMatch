import { SPEND_LIMITS } from './constants';
import type { SpendSettings, SwipeKind } from './types';

export function buyUsd(preset: number, kind: SwipeKind, s: SpendSettings): number {
  return preset * (kind === 'super' ? s.superMultiplier : 1);
}

export function validateSpendSettings(s: SpendSettings): { ok: true } | { ok: false; error: string } {
  const max = SPEND_LIMITS.maxPerBuyUsd;
  const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
  if (!s || !Array.isArray(s.presetsUsd) || !s.presetsUsd.every(num) || !num(s.superMultiplier) || !num(s.dailyCapUsd) || !num(s.slippageBps)) {
    return { ok: false, error: 'Spend settings must be finite numbers' };
  }
  if (s.presetsUsd.length === 0) return { ok: false, error: 'At least one preset is required' };
  if (!(s.superMultiplier >= 1)) return { ok: false, error: 'Super multiplier must be at least 1' };
  for (const p of s.presetsUsd) {
    if (!(p > 0)) return { ok: false, error: 'Presets must be positive' };
    if (p > max) return { ok: false, error: `Preset $${p} exceeds the $${max} per-buy limit` };
    if (buyUsd(p, 'super', s) > max) {
      return { ok: false, error: `Super buy for preset $${p} exceeds the $${max} per-buy limit` };
    }
  }
  if (!(s.dailyCapUsd > 0) || s.dailyCapUsd > SPEND_LIMITS.maxDailyCapUsd) {
    return { ok: false, error: `Daily cap must be between 0 and $${SPEND_LIMITS.maxDailyCapUsd}` };
  }
  if (s.slippageBps < SPEND_LIMITS.minSlippageBps || s.slippageBps > SPEND_LIMITS.maxSlippageBps) {
    return {
      ok: false,
      error: `Slippage must be ${SPEND_LIMITS.minSlippageBps}-${SPEND_LIMITS.maxSlippageBps} bps`,
    };
  }
  return { ok: true };
}
