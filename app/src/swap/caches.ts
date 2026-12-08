import { address } from '@solana/kit'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { connectionFor } from '../solana/rpc'
import { useStore } from '../state/store'

/** Only `true` is cached for the session: the Worker also answers false on transient upstream failures. */
const tradableCache = new Map<string, true>()
const decimalsCache = new Map<string, number>()

export function __resetSwapCaches() {
  tradableCache.clear()
  decimalsCache.clear()
}

/**
 * Session-cached `tradable` lookup. A failed lookup is not cached and is treated as tradable: the
 * subsequent `/swap/build` reports `no_route` authoritatively, so we never block a buy on a flaky probe.
 */
export async function isTradable(mint: string): Promise<boolean> {
  const hit = tradableCache.get(mint)
  if (hit !== undefined) return hit
  try {
    const { tradable } = await api.tradable(mint)
    if (tradable) tradableCache.set(mint, true)
    return tradable
  } catch {
    return true
  }
}

/** Token / Token-2022 mint decimals via mainnet RPC (jsonParsed), cached per mint. null if unreadable. */
export async function getMintDecimals(mint: string): Promise<number | null> {
  const hit = decimalsCache.get(mint)
  if (hit !== undefined) return hit
  try {
    const res = await connectionFor('mainnet').getAccountInfo(address(mint), { encoding: 'jsonParsed' }).send()
    const data = res.value?.data as { parsed?: { info?: { decimals?: unknown } } } | undefined
    const d = data?.parsed?.info?.decimals
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 18) return null
    decimalsCache.set(mint, d)
    return d
  } catch {
    return null
  }
}

/** Display only: at most 6 decimals (truncated), trailing zeros trimmed. */
export function displayAmount(exact: string): string {
  const [whole, frac = ''] = exact.split('.')
  const f = frac.slice(0, 6).replace(/0+$/, '')
  return f ? `${whole}.${f}` : whole
}

/** Raw base units -> UI string, exact (BigInt), trimmed of trailing zeros. */
export function formatUnits(raw: string, decimals: number): string | null {
  if (!/^\d+$/.test(raw)) return null
  const s = raw.padStart(decimals + 1, '0')
  const whole = s.slice(0, s.length - decimals)
  const frac = s.slice(s.length - decimals).replace(/0+$/, '')
  return frac ? `${whole}.${frac}` : whole
}

/** Card badge: true only once the Worker says the mint has no swap route (mainnet only). */
export function useNotTradable(mint: string): boolean {
  const network = useStore((s) => s.network)
  const [notTradable, setNotTradable] = useState(false)
  useEffect(() => {
    setNotTradable(false)
    if (network !== 'mainnet') return
    let live = true
    isTradable(mint).then((t) => live && setNotTradable(!t))
    return () => {
      live = false
    }
  }, [mint, network])
  return notTradable
}
