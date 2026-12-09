import { DEFAULT_DEALBREAKERS, type FlagId, type TokenCard } from '@moonmatch/shared'
import type { ChartPoint, Holder } from '../api/client'
import { colors, crushShades } from '../theme'
import { VERIFIED_MIN_GT_SCORE, top10IsRed } from './cardFacts'
import { formatCompact, formatCount, formatPrice, shortWallet } from './format'

const NA = 'n/a'
const finite = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n)
const clampPct = (n: number) => Math.max(0, Math.min(100, n))

// ---------------------------------------------------------------------------------------------------------------
// Safety check (flags page)

export type TileStatus = 'pass' | 'warn' | 'fail' | 'na'
export type SafetyTileId = 'mint' | 'freeze' | 'honeypot' | 'top10' | 'liquidity' | 'gt'

export interface SafetyTile {
  id: SafetyTileId
  label: string
  value: string
  /** Small muted text after the value (" / 100"). */
  suffix?: string
  status: TileStatus
}

/** GT score bands: 70+ solid, 40 to 69 okay, under 40 risky. */
export const GT_OK_MIN = 40
export function gtStatus(score: number | null | undefined): TileStatus {
  if (!finite(score)) return 'na'
  if (score >= VERIFIED_MIN_GT_SCORE) return 'pass'
  return score >= GT_OK_MIN ? 'warn' : 'fail'
}

/**
 * The six tiles shown on every card, derived from the card's flags and fields. The Worker only emits a flag
 * when something is known, so "Revoked" / "Not detected" are inferred from token info having been read:
 * a mint authority flag (red or green) means the authorities were reported.
 */
export function safetyTiles(card: TokenCard): SafetyTile[] {
  const has = (id: FlagId) => card.flags.some((f) => f.id === id)
  const mintActive = has('mint_authority')
  const mintRevoked = has('no_mint_authority')
  const issuer = has('issuer_controls')
  const authoritiesKnown = mintActive || mintRevoked
  const infoKnown = authoritiesKnown || issuer || finite(card.gtScore) || finite(card.holders) || has('dev_holding')

  const mint: SafetyTile = mintActive
    ? { id: 'mint', label: 'Mint authority', value: 'Active', status: 'fail' }
    : mintRevoked
      ? { id: 'mint', label: 'Mint authority', value: 'Revoked', status: 'pass' }
      : issuer
        ? { id: 'mint', label: 'Mint authority', value: 'Active', status: 'warn' }
        : { id: 'mint', label: 'Mint authority', value: 'Unknown', status: 'na' }

  // RWA issuers keep control on purpose: when the mint is revoked the issuer flag means freeze is held.
  const freeze: SafetyTile = has('freeze_authority')
    ? { id: 'freeze', label: 'Freeze authority', value: 'Active', status: 'fail' }
    : issuer && mintRevoked
      ? { id: 'freeze', label: 'Freeze authority', value: 'Active', status: 'warn' }
      : authoritiesKnown && !issuer
        ? { id: 'freeze', label: 'Freeze authority', value: 'Revoked', status: 'pass' }
        : { id: 'freeze', label: 'Freeze authority', value: 'Unknown', status: 'na' }

  const honeypot: SafetyTile = has('honeypot')
    ? { id: 'honeypot', label: 'Honeypot', value: 'Possible', status: 'fail' }
    : infoKnown
      ? { id: 'honeypot', label: 'Honeypot', value: 'Not detected', status: 'pass' }
      : { id: 'honeypot', label: 'Honeypot', value: 'Unknown', status: 'na' }

  const top10: SafetyTile = finite(card.top10Pct)
    ? {
        id: 'top10',
        label: 'Top 10 own',
        value: `${Math.round(card.top10Pct)}%`,
        status: top10IsRed(card) ? 'fail' : 'pass',
      }
    : { id: 'top10', label: 'Top 10 own', value: NA, status: 'na' }

  const liq = card.liquidityUsd
  const liquidity: SafetyTile = finite(liq)
    ? {
        id: 'liquidity',
        label: 'Liquidity',
        value: formatCompact(liq, '$'),
        status: liq < DEFAULT_DEALBREAKERS.minLiquidityUsd || has('low_liquidity') ? 'fail' : 'pass',
      }
    : { id: 'liquidity', label: 'Liquidity', value: NA, status: 'na' }

  const gt: SafetyTile = finite(card.gtScore)
    ? {
        id: 'gt',
        label: 'GT score',
        value: String(Math.round(card.gtScore)),
        suffix: ' / 100',
        status: gtStatus(card.gtScore),
      }
    : { id: 'gt', label: 'GT score', value: NA, status: 'na' }

  return [mint, freeze, honeypot, top10, liquidity, gt]
}

// ---------------------------------------------------------------------------------------------------------------
// Admirers donut

/** Crush shades for the top 3 wallets, then the rest of the top 10, then everyone else. */
export const WALLET_SHADES = [colors.crush, crushShades.light, crushShades.lighter] as const
export const REST_OF_TOP10 = crushShades.dim
export const EVERYONE_ELSE = colors.line

export interface DonutSlice {
  key: string
  pct: number
  color: string
}
export interface LegendRow {
  key: string
  label: string
  /** Wallet addresses are set in mono. */
  mono: boolean
  value: string
  color: string
}

/**
 * Slices sum to 100. With a holder list: the top 3 wallets, the rest of the top 10 (no legend row, folded into
 * the "Top 10 own" strip) and everyone else. Without one: the top 10 against everyone else.
 */
export function admirerDonut(
  holders: Holder[] | null | undefined,
  top10Pct: number | null | undefined,
): { slices: DonutSlice[]; legend: LegendRow[] } {
  const top = (holders ?? [])
    .filter((h): h is Holder & { pct: number } => finite(h.pct))
    .slice(0, 3)
    .map((h) => ({ address: h.address, pct: clampPct(h.pct) }))
  const t10 = finite(top10Pct) ? clampPct(top10Pct) : null

  if (top.length === 0) {
    if (t10 === null) return { slices: [{ key: 'else', pct: 100, color: EVERYONE_ELSE }], legend: [] }
    return {
      slices: [
        { key: 'top10', pct: t10, color: colors.crush },
        { key: 'else', pct: 100 - t10, color: EVERYONE_ELSE },
      ],
      legend: [],
    }
  }

  const slices: DonutSlice[] = []
  let used = 0
  top.forEach((h, i) => {
    const pct = Math.min(h.pct, 100 - used)
    used += pct
    slices.push({ key: `w${i}`, pct, color: WALLET_SHADES[i] })
  })
  const rest = t10 !== null && t10 > used ? t10 - used : 0
  if (rest > 0) slices.push({ key: 'rest', pct: rest, color: REST_OF_TOP10 })
  const others = Math.max(0, 100 - used - rest)
  slices.push({ key: 'else', pct: others, color: EVERYONE_ELSE })

  const legend: LegendRow[] = top.map((h, i) => ({
    key: `w${i}`,
    label: shortWallet(h.address),
    mono: true,
    value: `${Math.round(h.pct)}%`,
    color: WALLET_SHADES[i],
  }))
  legend.push({
    key: 'else',
    label: 'Everyone else',
    mono: false,
    value: `${Math.round(others)}%`,
    color: EVERYONE_ELSE,
  })
  return { slices, legend }
}

const r2 = (n: number) => String(Math.round(n * 100) / 100)

/**
 * An SVG arc from `from` to `to` (fractions of a turn, clockwise from 12 o'clock), drawn as a stroke.
 * A full turn stops just short so the arc does not collapse onto its start.
 */
export function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const end = Math.min(to, from + 0.9999)
  if (!(end > from)) return ''
  const pt = (f: number) => {
    const a = f * 2 * Math.PI
    return `${r2(cx + r * Math.sin(a))} ${r2(cy - r * Math.cos(a))}`
  }
  const large = end - from > 0.5 ? 1 : 0
  return `M ${pt(from)} A ${r} ${r} 0 ${large} 1 ${pt(end)}`
}

// ---------------------------------------------------------------------------------------------------------------
// Price page

export function priceStats(
  points: ChartPoint[],
  volume24hUsd: number | null | undefined,
): { high: string; low: string; volume: string } {
  const closes = points.map((p) => p.c).filter(finite)
  return {
    high: closes.length ? formatPrice(Math.max(...closes)) : NA,
    low: closes.length ? formatPrice(Math.min(...closes)) : NA,
    volume: formatCompact(volume24hUsd ?? null, '$'),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Token profile "Last 24h"

export interface Trades24h {
  buys: string
  sells: string
  /** Buys / (buys + sells); null when either side is unknown or there were no trades. */
  buyShare: number | null
  detail: string
}

/** Null when the pool reported neither buys nor sells (cards cached before these fields existed included). */
export function trades24h(card: TokenCard): Trades24h | null {
  const buys = card.buys24h ?? null
  const sells = card.sells24h ?? null
  if (!finite(buys) && !finite(sells)) return null
  const total = finite(buys) && finite(sells) ? buys + sells : 0
  return {
    buys: formatCount(buys),
    sells: formatCount(sells),
    buyShare: total > 0 ? (buys as number) / total : null,
    detail: `${formatCount(card.buyers24h ?? null)} buyers · ${formatCount(card.sellers24h ?? null)} sellers · ${formatCompact(card.volume24hUsd ?? null, '$')} volume`,
  }
}
