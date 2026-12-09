import {
  DEFAULT_SPEND,
  PRACTICE,
  SPEND_LIMITS,
  TIERS,
  type Network,
  type SwipeKind,
  type Tier,
} from '@moonmatch/shared'
import { copy } from '../copy'
import { formatTierUsd } from './money'

/**
 * "How serious are you?": the dating tiers and their limits.
 * Real: the three spend presets (Coffee / Dinner / Weekend away), capped by the $50 per-buy limit and what is
 * left of the daily cap. Practice: PRACTICE.tiersUsd, capped by the bankroll's free cash.
 */

export type FixedTier = (typeof TIERS)[number]

export interface DateChoice {
  tier: Tier
  usd: number
}

export interface DateLimits {
  /** Practice: free cash in the bankroll; null while unknown (the server still enforces it). */
  cashUsd: number | null
  /** Real: what is left of today's cap; null while unknown. */
  dailyRemainingUsd: number | null
}

export interface TierOption {
  tier: FixedTier
  usd: number
  disabled: boolean
  /** Short reason shown under a disabled tier. */
  reason: string | null
}

const validPreset = (p: unknown): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0

/** The three tier amounts for a mode. Real treats stored presets as the tiers (DEFAULT_SPEND when fewer than 3). */
export function tierAmounts(network: Network, presets: readonly number[] | null | undefined): number[] {
  if (network === 'devnet') return [...PRACTICE.tiersUsd]
  const first = presets?.slice(0, 3) ?? []
  return first.length === 3 && first.every(validPreset) ? first : [...DEFAULT_SPEND.presetsUsd.slice(0, 3)]
}

/** Why `usd` cannot be spent, or null when it can (the amount must already be > 0). */
function overLimit(network: Network, usd: number, limits: DateLimits): string | null {
  if (network === 'devnet') {
    return limits.cashUsd !== null && usd > limits.cashUsd ? copy.dating.reasons.bankroll : null
  }
  if (usd > SPEND_LIMITS.maxPerBuyUsd) return copy.dating.reasons.perBuy
  if (limits.dailyRemainingUsd !== null && usd > limits.dailyRemainingUsd) return copy.dating.reasons.daily
  return null
}

export function tierOptions(network: Network, amounts: readonly number[], limits: DateLimits): TierOption[] {
  return TIERS.map((tier, i) => {
    const usd = amounts[i]
    const reason = overLimit(network, usd, limits)
    return { tier, usd, disabled: reason !== null, reason }
  })
}

/**
 * Pre-selected tier: Crush starts on Weekend away, otherwise the last tier chosen in this mode (Dinner the first
 * time). A disabled pick falls back to the largest enabled tier below it, else Custom.
 */
export function initialTier(kind: SwipeKind, last: Tier | undefined, options: TierOption[]): Tier {
  const want: Tier = kind === 'super' ? 'weekend' : (last ?? 'dinner')
  if (want === 'custom') return 'custom'
  const idx = options.findIndex((o) => o.tier === want)
  for (let i = idx; i >= 0; i--) if (!options[i].disabled) return options[i].tier
  return 'custom'
}

const floorCents = (n: number) => Math.floor(n * 100) / 100

/**
 * The most a custom date may be. Real: min($50, daily remaining). Practice: All-in, the free cash floored to
 * cents (cash is a REAL on the server with float drift; flooring never asks for more than is there).
 */
export function customCap(network: Network, limits: DateLimits): number {
  if (network === 'devnet') {
    return limits.cashUsd === null ? PRACTICE.bankrollUsd : Math.max(0, floorCents(limits.cashUsd))
  }
  const daily = limits.dailyRemainingUsd === null ? SPEND_LIMITS.maxPerBuyUsd : limits.dailyRemainingUsd
  return Math.max(0, floorCents(Math.min(SPEND_LIMITS.maxPerBuyUsd, daily)))
}

export interface QuickPick {
  label: string
  usd: number
}

export function quickPicks(network: Network, cap: number): QuickPick[] {
  const fixed = network === 'devnet' ? [25, 100, 500] : [2, 10, 20]
  const last = network === 'devnet' ? copy.dating.allIn : copy.dating.max(formatTierUsd(cap))
  return [...fixed.map((usd) => ({ label: formatTierUsd(usd), usd })), { label: last, usd: cap }]
}

/** Null when a custom amount is fine; otherwise the reason. */
export function validateCustom(network: Network, usd: number, limits: DateLimits): string | null {
  if (!Number.isFinite(usd) || !(usd > 0)) return copy.dating.reasons.empty
  if (network === 'devnet' && usd > customCap(network, limits)) return copy.dating.reasons.bankroll
  return overLimit(network, usd, limits)
}

const MAX_INT_DIGITS = 7

/** Keypad: digits, one dot, at most two decimals; `back` deletes. */
export function pressKey(text: string, key: string): string {
  if (key === 'back') return text.slice(0, -1)
  if (key === '.') {
    if (text.includes('.')) return text
    return text === '' ? '0.' : `${text}.`
  }
  if (!/^[0-9]$/.test(key)) return text
  const [int, dec] = text.split('.')
  if (dec !== undefined) return dec.length >= 2 ? text : `${text}${key}`
  if (int === '0') return key
  if (int.length >= MAX_INT_DIGITS) return text
  return `${text}${key}`
}

export const parseAmount = (text: string) => (text === '' ? 0 : Number(text))

/** "If it drops 30%": the dollar loss on `usd`, negative, in cents. */
export const dropLossUsd = (usd: number) => -Math.round(usd * 30) / 100
