import type { Dealbreakers, SpendSettings } from './types';

export const DEFAULT_DEALBREAKERS: Dealbreakers = {
  minLiquidityUsd: 10000,
  maxTop10Pct: null,
  hideMintAuthority: false,
  hideFreezeAuthority: false,
  hideHoneypots: true,
  minPoolAgeHours: 0,
};

export const DEFAULT_SPEND: SpendSettings = {
  presetsUsd: [1, 5, 25],
  superMultiplier: 3,
  dailyCapUsd: 100,
  slippageBps: 500,
};

export const SPEND_LIMITS = {
  maxPerBuyUsd: 50,
  maxDailyCapUsd: 500,
  minSlippageBps: 100,
  maxSlippageBps: 1000,
};

/** Practice mode: a paper bankroll per wallet and its dating tiers (Coffee, Dinner, Weekend away). */
export const PRACTICE = { bankrollUsd: 1000, tiersUsd: [10, 50, 250] };

export const ALLOWANCE = { base: 10, skr: 25, seeker: 10, skrThreshold: 100 };
export const FAUCET = { minBalanceSol: 0.02, dropSol: 0.05, cooldownHours: 24 };
export const GHOST = { sinceLikePct: -30, oneHourPct: -20, liquidityOneHourPct: -50, cooldownHours: 6 };
export const TASTE = { capReturn: 5, superWeight: 2, minPicks: 5, leaderboardSize: 50 };
export const CHAT_DAILY_LIMIT = 30;
export const ATTRIBUTION_TEXT = 'Data by Coingecko API';
