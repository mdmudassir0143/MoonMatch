import {
  SeekerConnect,
  type DappIdentity,
  type SeekerSignInPayload,
  type SeekerSignInResult,
} from '@solana-mobile/seeker-connect-react-native'
import { mwaBackend } from './mwa'

/**
 * One wallet API, two transports. On a Solana Mobile certified device (a Seeker) everything goes through Seeker
 * Connect; on any other Android phone it goes through standard Mobile Wallet Adapter, which opens the system
 * wallet chooser (Phantom, Solflare, the Fake Wallet, ...). Screens never see which one is active.
 */
export type WalletBackendKind = 'seeker' | 'mwa'

/** Which chain and dApp identity a request is for (`solana:devnet` / `solana:mainnet`). */
export interface WalletConfig {
  chain: string
  identity: DappIdentity
  /** Base58 account the session must sign with (the signed-in wallet); MWA refuses a different one. */
  expectedAddress?: string
}

/** The held authorization; `address` is base58. Seeker Connect's `StoredAuthorization` satisfies this. */
export interface WalletAuthorization {
  accounts: { address: string; label?: string }[]
  chain: string
}

export type WalletSignInPayload = SeekerSignInPayload
/** Same shape for both backends: base58 `address`, raw signed message bytes and the 64-byte signature. */
export type WalletSignInResult = SeekerSignInResult

/** What `withWallet` hands its callback: requests made inside one authorized session on an explicit chain. */
export interface WalletSession {
  /** One signature per payload, as raw bytes. */
  signAndSendTransactions(payloads: Uint8Array[]): Promise<Uint8Array[]>
  /** Signs every payload with each base58 address. */
  signMessages(addresses: string[], payloads: Uint8Array[]): Promise<Uint8Array[]>
}

export interface WalletBackend {
  kind: WalletBackendKind
  /** The cached authorization for `cfg.chain`, without launching the wallet. */
  restore(cfg: WalletConfig): Promise<WalletAuthorization | null>
  /** Reauthorizes with the cached token, or authorizes afresh. */
  connect(cfg: WalletConfig): Promise<WalletAuthorization>
  /** Sign In With Solana; may throw `SignInUnsupportedError` so the caller falls back to signMessages. */
  signIn(cfg: WalletConfig, payload?: WalletSignInPayload): Promise<WalletSignInResult>
  signMessages(cfg: WalletConfig, address: string, message: Uint8Array): Promise<Uint8Array>
  signAndSendTransactions(cfg: WalletConfig, payloads: Uint8Array[]): Promise<Uint8Array[]>
  /** Forgets the authorization for `cfg.chain`. */
  disconnect(cfg: WalletConfig): Promise<void>
  /** Runs `fn` against an authorized session on `cfg.chain`. */
  session<T>(cfg: WalletConfig, fn: (session: WalletSession) => Promise<T>): Promise<T>
}

async function seeker(cfg: WalletConfig) {
  await SeekerConnect.configure({ chain: cfg.chain, identity: cfg.identity })
  return SeekerConnect
}

/** Seeker Connect, exactly as the app used it before MWA existed. */
export const seekerBackend: WalletBackend = {
  kind: 'seeker',
  async restore(cfg) {
    const restored = await (await seeker(cfg)).restore()
    return restored?.chain === cfg.chain ? restored : null
  },
  async connect(cfg) {
    return (await seeker(cfg)).connect()
  },
  async signIn(cfg, payload) {
    return (await seeker(cfg)).signIn(payload)
  },
  async signMessages(cfg, address, message) {
    const [signed] = await (await seeker(cfg)).signMessages([address], [message])
    return signed
  },
  async signAndSendTransactions(cfg, payloads) {
    return (await seeker(cfg)).signAndSendTransactions(payloads)
  },
  async disconnect(cfg) {
    await (await seeker(cfg)).disconnect()
  },
  async session(cfg, fn) {
    const client = await seeker(cfg)
    await client.connect()
    return fn(client)
  },
}

/** Seeker Connect answering slower than this means "not a Seeker": use MWA rather than hang the wallet. */
export const AVAILABILITY_TIMEOUT_MS = 3000

/**
 * Picks the backend once per app run: `certified` (the device's own Seeker wallet) keeps Seeker Connect, anything
 * else (`other`, `none`, or Seeker Connect failing or taking over 3 s to answer) uses standard Mobile Wallet Adapter.
 */
export async function selectWalletBackend(
  cfg: WalletConfig,
  backends: { seeker: WalletBackend; mwa: WalletBackend },
  timeoutMs = AVAILABILITY_TIMEOUT_MS,
): Promise<WalletBackend> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs)
  })
  try {
    const availability = await Promise.race([
      (async () => {
        await SeekerConnect.configure({ chain: cfg.chain, identity: cfg.identity })
        return SeekerConnect.walletAvailability()
      })(),
      timeout,
    ])
    return availability === 'certified' ? backends.seeker : backends.mwa
  } catch {
    return backends.mwa
  } finally {
    clearTimeout(timer)
  }
}

let selected: Promise<WalletBackend> | null = null

/** The active backend (cached after the first call). */
export function getWalletBackend(cfg: WalletConfig): Promise<WalletBackend> {
  if (!selected) {
    selected = selectWalletBackend(cfg, { seeker: seekerBackend, mwa: mwaBackend })
  }
  return selected
}

/** Test hook: forget the cached choice. */
export function resetWalletBackend() {
  selected = null
}
