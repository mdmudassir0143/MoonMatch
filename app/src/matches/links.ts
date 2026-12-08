import type { Network } from '@moonmatch/shared'

/** Where a profile / chat was opened from, so going to the other one can step back instead of stacking. */
export type From = 'profile' | 'chat'

const query = (network: Network, from?: From) => `?network=${network}${from ? `&from=${from}` : ''}`

/** Profile and chat routes always carry the mode their match belongs to (cross-mode links open read-only). */
export const profileHref = (mint: string, network: Network, from?: 'chat') => `/token/${mint}${query(network, from)}`
export const chatHref = (mint: string, network: Network, from?: 'profile') => `/chat/${mint}${query(network, from)}`

/** A valid `network` route param, else the current mode. */
export const viewNetworkOf = (param: string | undefined, current: Network): Network =>
  param === 'devnet' || param === 'mainnet' ? param : current
