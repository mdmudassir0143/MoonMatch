import type { AuthorizationResult } from '@solana-mobile/mobile-wallet-adapter-protocol'
import { transact as kitTransact, type KitMobileWallet } from '@solana-mobile/mobile-wallet-adapter-protocol-kit'
import { getBase58Decoder, getBase58Encoder, getTransactionDecoder } from '@solana/kit'
import { Base64 } from 'js-base64'
import type {
  WalletAuthorization,
  WalletBackend,
  WalletConfig,
  WalletSession,
  WalletSignInPayload,
  WalletSignInResult,
} from './backend'
import { NO_WALLET_MESSAGE, SignInUnsupportedError, WalletRejectedError, WalletUnavailableError } from './errors'

/**
 * Standard Mobile Wallet Adapter backend for phones that are not a Seeker. `transact()` fires the MWA association
 * intent, so Android shows its wallet chooser (or opens the only installed MWA wallet). Each call is one session:
 * authorize (or reauthorize with the cached auth_token for that chain), then the request.
 */

/** What we persist per chain. The auth_token stays in SecureStore and never goes to logs or errors. */
export interface StoredMwaAuth {
  authToken: string
  /** Base58 addresses. */
  accounts: { address: string; label?: string }[]
  chain: string
  /** Identifies the wallet app that issued the token. */
  walletUriBase?: string
}

export interface MwaTokenStore {
  get(chain: string): Promise<StoredMwaAuth | null>
  set(chain: string, auth: StoredMwaAuth): Promise<void>
  clear(chain: string): Promise<void>
}

export type MwaTransact = <T>(callback: (wallet: KitMobileWallet) => Promise<T>) => Promise<T>

// MWA protocol error codes (SolanaMobileWalletAdapterProtocolErrorCode).
const ERROR_AUTHORIZATION_FAILED = -1
const ERROR_NOT_SIGNED = -3
const ERROR_NOT_SUBMITTED = -4
const ERROR_WALLET_NOT_FOUND = 'ERROR_WALLET_NOT_FOUND'
const ERROR_ASSOCIATION_CANCELLED = 'ERROR_ASSOCIATION_CANCELLED'

/** Chains the app signs on (Practice likes on devnet, Real swaps on mainnet). */
const KNOWN_CHAINS = ['solana:devnet', 'solana:mainnet']

type MaybeMwaError = { name?: unknown; code?: unknown; message?: unknown } | null | undefined

function message(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

/** A JSON-RPC error the wallet sent back (code is a number). */
function protocolCode(err: unknown): number | null {
  const e = err as MaybeMwaError
  return e && typeof e.code === 'number' ? e.code : null
}

/**
 * MWA errors to the app's two wallet errors. Declined / cancelled (wallet said no, or the user backed out of the
 * chooser) is a rejection; everything else (no wallet installed, association or session failure) is unavailable.
 */
export function mapMwaError(err: unknown): Error {
  if (
    err instanceof WalletRejectedError ||
    err instanceof WalletUnavailableError ||
    err instanceof SignInUnsupportedError
  ) {
    return err
  }
  const code = protocolCode(err)
  if (code !== null) {
    return code === ERROR_AUTHORIZATION_FAILED || code === ERROR_NOT_SIGNED
      ? new WalletRejectedError(message(err))
      : new WalletUnavailableError(message(err))
  }
  const textCode = (err as MaybeMwaError)?.code
  if (typeof textCode === 'string') {
    if (textCode === ERROR_WALLET_NOT_FOUND) return new WalletUnavailableError(NO_WALLET_MESSAGE)
    // The native module rejects a dismissed chooser / wallet with "... cancelled by user" as the code.
    if (textCode === ERROR_ASSOCIATION_CANCELLED || /cancel/i.test(textCode)) {
      return new WalletRejectedError(message(err))
    }
  }
  return new WalletUnavailableError(message(err))
}

const b58 = { encode: getBase58Encoder(), decode: getBase58Decoder() }
const base64ToBase58 = (b64: string) => b58.decode.decode(Base64.toUint8Array(b64))
const base58ToBase64 = (address: string) => Base64.fromUint8Array(new Uint8Array(b58.encode.encode(address)))

function storeKey(chain: string) {
  // SecureStore keys allow only [A-Za-z0-9._-].
  return `moonmatch.mwa.${chain.replace(/[^A-Za-z0-9._-]/g, '_')}`
}

// Loaded on first use so importing the wallet layer never pulls the native module in (tests, web).
const secureStore = () => import('expo-secure-store')

export const secureTokenStore: MwaTokenStore = {
  async get(chain) {
    try {
      const raw = await (await secureStore()).getItemAsync(storeKey(chain))
      return raw ? (JSON.parse(raw) as StoredMwaAuth) : null
    } catch {
      return null
    }
  },
  async set(chain, auth) {
    await (await secureStore()).setItemAsync(storeKey(chain), JSON.stringify(auth))
  },
  async clear(chain) {
    await (await secureStore()).deleteItemAsync(storeKey(chain))
  },
}

function toStored(result: AuthorizationResult, chain: string): StoredMwaAuth {
  return {
    authToken: result.auth_token,
    accounts: result.accounts.map((a) => ({
      address: base64ToBase58((a as { address: string }).address),
      label: (a as { label?: string }).label,
    })),
    chain,
    walletUriBase: result.wallet_uri_base,
  }
}

function toAuthorization(auth: StoredMwaAuth): WalletAuthorization {
  return { accounts: auth.accounts, chain: auth.chain }
}

/** MWA wants a `namespace:reference` chain id; the app only ever passes `solana:devnet` / `solana:mainnet`. */
const chainId = (cfg: WalletConfig) => cfg.chain as `${string}:${string}`

/** Host of the identity URI: the SIWS domain default, like Seeker Connect. */
function hostOf(uri: string) {
  return uri.replace(/^[a-z]+:\/\//i, '').split('/')[0]
}

export function createMwaBackend({ transact, store }: { transact: MwaTransact; store: MwaTokenStore }): WalletBackend {
  /** Reauthorizes with the cached token (no prompt); a stale or foreign token falls back to a fresh authorize. */
  async function authorize(wallet: KitMobileWallet, cfg: WalletConfig): Promise<StoredMwaAuth> {
    const cached = await store.get(cfg.chain)
    if (cached) {
      try {
        const result = await wallet.authorize({
          identity: cfg.identity,
          chain: chainId(cfg),
          auth_token: cached.authToken,
        })
        const next = toStored(result, cfg.chain)
        await store.set(cfg.chain, next)
        return next
      } catch (err) {
        if (protocolCode(err) !== ERROR_AUTHORIZATION_FAILED) throw err
        await store.clear(cfg.chain)
      }
    }
    const result = await wallet.authorize({ identity: cfg.identity, chain: chainId(cfg) })
    const next = toStored(result, cfg.chain)
    await store.set(cfg.chain, next)
    return next
  }

  function sessionFor(wallet: KitMobileWallet): WalletSession {
    return {
      async signAndSendTransactions(payloads) {
        // Decoded only to satisfy the kit API; the wire bytes (fee payer, blockhash, signatures) are unchanged.
        const transactions = payloads.map((bytes) => getTransactionDecoder().decode(bytes))
        return wallet.signAndSendTransactions({ transactions })
      },
      async signMessages(addresses, payloads) {
        return wallet.signMessages({ addresses: addresses.map(base58ToBase64), payloads })
      },
    }
  }

  async function session<T>(cfg: WalletConfig, fn: (session: WalletSession) => Promise<T>): Promise<T> {
    try {
      return await transact(async (wallet) => {
        await authorize(wallet, cfg)
        return fn(sessionFor(wallet))
      })
    } catch (err) {
      throw mapMwaError(err)
    }
  }

  return {
    kind: 'mwa',
    async restore(cfg) {
      const cached = await store.get(cfg.chain)
      return cached ? toAuthorization(cached) : null
    },
    async connect(cfg) {
      try {
        return toAuthorization(await transact((wallet) => authorize(wallet, cfg)))
      } catch (err) {
        throw mapMwaError(err)
      }
    },
    async signIn(cfg, payload: WalletSignInPayload = {}): Promise<WalletSignInResult> {
      const signInPayload = { domain: hostOf(cfg.identity.uri), ...payload }
      try {
        return await transact(async (wallet) => {
          const result = await wallet.authorize({
            identity: cfg.identity,
            chain: chainId(cfg),
            sign_in_payload: signInPayload,
          })
          await store.set(cfg.chain, toStored(result, cfg.chain))
          const signIn = result.sign_in_result
          if (!signIn) throw new SignInUnsupportedError()
          const publicKey = Base64.toUint8Array(signIn.address)
          const signature = Base64.toUint8Array(signIn.signature)
          return {
            address: b58.decode.decode(publicKey),
            publicKey,
            // js-base64 also reads the base64url text the MWA library uses when it signs the SIWS message itself.
            signedMessage: Base64.toUint8Array(signIn.signed_message),
            signature: signature.length === 64 ? signature : signature.slice(signature.length - 64),
          }
        })
      } catch (err) {
        const code = protocolCode(err)
        // A wallet that chokes on sign_in_payload (invalid params, unknown method) gets the signMessages fallback.
        if (
          code !== null &&
          code !== ERROR_AUTHORIZATION_FAILED &&
          code !== ERROR_NOT_SIGNED &&
          code !== ERROR_NOT_SUBMITTED
        ) {
          throw new SignInUnsupportedError(message(err))
        }
        throw mapMwaError(err)
      }
    },
    async signMessages(cfg, address, msg) {
      const [signed] = await session(cfg, (s) => s.signMessages([address], [msg]))
      return signed
    },
    async signAndSendTransactions(cfg, payloads) {
      return session(cfg, (s) => s.signAndSendTransactions(payloads))
    },
    async disconnect(cfg) {
      // Logout forgets every chain's token (Practice and Real), so the next wallet starts clean.
      const chains = [...new Set([cfg.chain, ...KNOWN_CHAINS])]
      const tokens: string[] = []
      for (const chain of chains) {
        const cached = await store.get(chain)
        await store.clear(chain)
        if (cached && !tokens.includes(cached.authToken)) tokens.push(cached.authToken)
      }
      if (tokens.length === 0) return
      try {
        await transact(async (wallet) => {
          for (const auth_token of tokens) await wallet.deauthorize({ auth_token })
        })
      } catch {
        // Best effort: the tokens are already forgotten locally, so the next connect authorizes afresh.
      }
    },
    session,
  }
}

export const mwaBackend = createMwaBackend({
  transact: <T>(callback: (wallet: KitMobileWallet) => Promise<T>) => kitTransact(callback) as Promise<T>,
  store: secureTokenStore,
})
