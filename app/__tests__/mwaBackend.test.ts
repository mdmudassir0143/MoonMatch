import {
  address,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Transaction,
} from '@solana/kit'
import { Base64 } from 'js-base64'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signIn as appSignIn } from '../src/wallet/auth'
import type { WalletBackend } from '../src/wallet/backend'
import {
  NO_WALLET_MESSAGE,
  SignInUnsupportedError,
  WalletRejectedError,
  WalletUnavailableError,
} from '../src/wallet/errors'
import {
  createMwaBackend,
  feePayerSignature,
  mapMwaError,
  type MwaTokenStore,
  type StoredMwaAuth,
} from '../src/wallet/mwa'

const pause = vi.fn(async (_ms: number) => {})
const submit = vi.fn(async (_chain: string, _signed: Uint8Array) => new Uint8Array(64).fill(5))

const identity = { name: 'Moonmatch', uri: 'https://moonmatch.app' }
const devnet = { chain: 'solana:devnet', identity }
const mainnet = { chain: 'solana:mainnet', identity }

const PUBKEY = new Uint8Array(32).fill(7)
const ADDRESS = getBase58Decoder().decode(PUBKEY)
const PUBKEY_B64 = Base64.fromUint8Array(PUBKEY)
const TOKEN = 'secret-auth-token'

/** Errors shaped like the MWA library's (it is never imported here; the backend reads name / code only). */
function protocolError(code: number, message = 'wallet said no') {
  return Object.assign(new Error(message), { name: 'SolanaMobileWalletAdapterProtocolError', code })
}
function adapterError(code: string, message = code) {
  return Object.assign(new Error(message), { name: 'SolanaMobileWalletAdapterError', code })
}

function memoryStore(): MwaTokenStore & { data: Map<string, StoredMwaAuth> } {
  const data = new Map<string, StoredMwaAuth>()
  return {
    data,
    get: vi.fn(async (chain: string) => data.get(chain) ?? null),
    set: vi.fn(async (chain: string, auth: StoredMwaAuth) => void data.set(chain, auth)),
    clear: vi.fn(async (chain: string) => void data.delete(chain)),
  }
}

function fakeWallet() {
  const sign = vi.fn(async ({ transactions }: { transactions: Transaction[] }) => transactions)
  return {
    authorize: vi.fn(async (_p: Record<string, unknown>) => ({
      accounts: [{ address: PUBKEY_B64, label: 'Fake Wallet' }],
      auth_token: TOKEN,
      wallet_uri_base: 'https://fakewallet.example',
    })),
    deauthorize: vi.fn(async () => ({})),
    signMessages: vi.fn(async ({ payloads }: { addresses: string[]; payloads: Uint8Array[] }) =>
      payloads.map((p) => new Uint8Array([...p, ...new Uint8Array(64).fill(9)])),
    ),
    // The backend calls signTransactions and broadcasts itself; both names point at one spy so the assertions
    // below read as "the wallet was asked to sign these".
    signTransactions: sign,
    signAndSendTransactions: sign,
  }
}

let wallet: ReturnType<typeof fakeWallet>
let store: ReturnType<typeof memoryStore>
let transact: ReturnType<typeof vi.fn>
let backend: WalletBackend

beforeEach(() => {
  wallet = fakeWallet()
  store = memoryStore()
  transact = vi.fn(async (cb: (w: unknown) => Promise<unknown>) => cb(wallet))
  backend = createMwaBackend({ transact: transact as never, store, pause, submit })
})

const tx = pipe(
  createTransactionMessage({ version: 0 }),
  (t) => setTransactionMessageFeePayer(address(ADDRESS), t),
  (t) =>
    setTransactionMessageLifetimeUsingBlockhash(
      { blockhash: '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi' as never, lastValidBlockHeight: 1n },
      t,
    ),
  compileTransaction,
)
const txBytes = new Uint8Array(getTransactionEncoder().encode(tx))

describe('MWA connect / reauthorize', () => {
  it('authorizes with the app identity on the requested chain and caches the token per chain', async () => {
    const auth = await backend.connect(devnet)
    expect(wallet.authorize).toHaveBeenCalledWith({ identity, chain: 'solana:devnet' })
    expect(auth).toEqual({ accounts: [{ address: ADDRESS, label: 'Fake Wallet' }], chain: 'solana:devnet' })
    expect(store.data.get('solana:devnet')?.authToken).toBe(TOKEN)
    expect(store.data.has('solana:mainnet')).toBe(false)
    expect(await backend.restore(devnet)).toEqual(auth)
    expect(await backend.restore(mainnet)).toBeNull()
  })

  it('reauthorizes with the cached auth_token (no fresh authorize)', async () => {
    await backend.connect(devnet)
    wallet.authorize.mockClear()
    await backend.connect(devnet)
    expect(wallet.authorize).toHaveBeenCalledTimes(1)
    expect(wallet.authorize).toHaveBeenCalledWith({ identity, chain: 'solana:devnet', auth_token: TOKEN })
  })

  it('a stale token (authorization failed) is dropped and a fresh authorize follows in the same session', async () => {
    await backend.connect(devnet)
    wallet.authorize.mockClear()
    wallet.authorize.mockRejectedValueOnce(protocolError(-1))
    await backend.connect(devnet)
    expect(transact).toHaveBeenCalledTimes(2)
    expect(wallet.authorize.mock.calls.map((c) => c[0])).toEqual([
      { identity, chain: 'solana:devnet', auth_token: TOKEN },
      { identity, chain: 'solana:devnet' },
    ])
  })
})

describe('MWA Sign In With Solana', () => {
  const payload = { domain: 'moonmatch.app', statement: 'Sign in to Moonmatch', nonce: 'n1', version: '1' }

  it('authorizes with sign_in_payload and maps sign_in_result to the shape /auth/verify needs', async () => {
    const signedMessage = new TextEncoder().encode('moonmatch.app wants you to sign in')
    const signature = new Uint8Array(64).fill(3)
    wallet.authorize.mockResolvedValueOnce({
      accounts: [{ address: PUBKEY_B64, label: 'Fake Wallet' }],
      auth_token: TOKEN,
      wallet_uri_base: 'x',
      sign_in_result: {
        address: PUBKEY_B64,
        signed_message: Base64.fromUint8Array(signedMessage),
        signature: Base64.fromUint8Array(signature),
      },
    } as never)
    const out = await backend.signIn(devnet, payload)
    expect(wallet.authorize).toHaveBeenCalledWith({ identity, chain: 'solana:devnet', sign_in_payload: payload })
    expect(out.address).toBe(ADDRESS)
    expect(out.publicKey).toEqual(PUBKEY)
    expect(out.signedMessage).toEqual(signedMessage)
    expect(out.signature).toEqual(signature)
    // The provider restores right after sign-in, so the token must already be cached.
    expect((await backend.restore(devnet))?.accounts[0].address).toBe(ADDRESS)
  })

  it('reads the base64url SIWS text the MWA library produces when it signs the message itself', async () => {
    const text = 'moonmatch.app wants you to sign in with your Solana account:\n???>>>'
    const b64url = Base64.encodeURI(text)
    expect(b64url).toMatch(/[-_]/)
    wallet.authorize.mockResolvedValueOnce({
      accounts: [{ address: PUBKEY_B64 }],
      auth_token: TOKEN,
      wallet_uri_base: 'x',
      sign_in_result: {
        address: PUBKEY_B64,
        signed_message: b64url,
        signature: Base64.fromUint8Array(new Uint8Array(64)),
      },
    } as never)
    const out = await backend.signIn(devnet, payload)
    expect(new TextDecoder().decode(out.signedMessage)).toBe(text)
  })

  it('defaults the SIWS domain to the identity host', async () => {
    await backend.signIn(devnet, { nonce: 'n' }).catch(() => {})
    expect(wallet.authorize.mock.calls[0][0].sign_in_payload).toEqual({ domain: 'moonmatch.app', nonce: 'n' })
  })

  it('no sign_in_result or a wallet that rejects the payload format means SignInUnsupportedError', async () => {
    await expect(backend.signIn(devnet, payload)).rejects.toBeInstanceOf(SignInUnsupportedError)
    wallet.authorize.mockRejectedValueOnce(protocolError(-32602, 'invalid params'))
    await expect(backend.signIn(devnet, payload)).rejects.toBeInstanceOf(SignInUnsupportedError)
  })

  it('a declined sign-in is a WalletRejectedError, a missing wallet is unavailable', async () => {
    wallet.authorize.mockRejectedValueOnce(protocolError(-1))
    await expect(backend.signIn(devnet, payload)).rejects.toBeInstanceOf(WalletRejectedError)
    transact.mockRejectedValueOnce(adapterError('ERROR_WALLET_NOT_FOUND'))
    await expect(backend.signIn(devnet, payload)).rejects.toThrow(NO_WALLET_MESSAGE)
  })

  it('app signIn() falls back to connect + signMessages when the wallet cannot do sign_in_payload', async () => {
    const api = {
      nonce: vi.fn(async () => ({ nonce: 'abc' })),
      verify: vi.fn(async () => ({ token: 'jwt', wallet: ADDRESS })),
    }
    const walletApi = {
      account: undefined,
      signIn: (p?: object) => backend.signIn(devnet, p),
      connect: async () => {
        const a = await backend.connect(devnet)
        return { address: a.accounts[0].address as never, label: 'x' }
      },
      signMessages: (msg: Uint8Array, addr?: string) => backend.signMessages(devnet, addr!, msg),
    }
    const out = await appSignIn(walletApi, api)
    expect(out).toEqual({ jwt: 'jwt', wallet: ADDRESS })
    expect(wallet.signMessages.mock.calls[0][0].addresses).toEqual([PUBKEY_B64])
    const sent = (api.verify.mock.calls as unknown as [{ address: string; signature: string }][])[0][0]
    expect(sent.address).toBe(ADDRESS)
    expect(Base64.toUint8Array(sent.signature)).toEqual(new Uint8Array(64).fill(9))
  })
})

describe('MWA explicit-chain signing', () => {
  it('signs and sends prebuilt bytes on mainnet untouched, returning the raw signatures', async () => {
    const sigs = await backend.signAndSendTransactions(mainnet, [txBytes])
    expect(wallet.authorize).toHaveBeenCalledWith({ identity, chain: 'solana:mainnet' })
    const sent = wallet.signAndSendTransactions.mock.calls[0][0].transactions[0]
    expect(getBase64EncodedWireTransaction(sent)).toBe(Base64.fromUint8Array(txBytes))
    expect(sigs).toEqual([new Uint8Array(64).fill(5)])
    expect(store.data.has('solana:mainnet')).toBe(true)
  })

  it('session() authorizes once on the sign-in chain (same account), runs every request, broadcasts on the given chain', async () => {
    submit.mockClear()
    await backend.session(devnet, async (s) => {
      await s.signMessages([ADDRESS], [new Uint8Array([1])])
      await s.signAndSendTransactions([txBytes])
    })
    expect(transact).toHaveBeenCalledTimes(1)
    expect(wallet.authorize).toHaveBeenCalledWith({ identity, chain: 'solana:mainnet' })
    expect(submit).toHaveBeenCalledWith('solana:devnet', expect.any(Uint8Array))
    expect(wallet.signMessages.mock.calls[0][0].addresses).toEqual([PUBKEY_B64])
  })

  it('signMessages signs for the explicit address', async () => {
    const out = await backend.signMessages(devnet, ADDRESS, new Uint8Array([1, 2]))
    expect(wallet.signMessages).toHaveBeenCalledWith({ addresses: [PUBKEY_B64], payloads: [new Uint8Array([1, 2])] })
    expect(out.length).toBe(66)
  })

  it('a declined signature is WalletRejectedError', async () => {
    wallet.signAndSendTransactions.mockRejectedValueOnce(protocolError(-3))
    await expect(backend.signAndSendTransactions(mainnet, [txBytes])).rejects.toBeInstanceOf(WalletRejectedError)
  })
})

describe('MWA disconnect', () => {
  it('stays local: forgets every chain token and never launches the wallet', async () => {
    await backend.connect(devnet)
    await backend.connect(mainnet)
    transact.mockClear()
    await backend.disconnect(devnet)
    expect(transact).not.toHaveBeenCalled()
    expect(wallet.deauthorize).not.toHaveBeenCalled()
    expect(store.data.size).toBe(0)
    expect(await backend.restore(devnet)).toBeNull()
    expect(await backend.restore(mainnet)).toBeNull()
  })

  it('does not launch the wallet when nothing is cached', async () => {
    await backend.disconnect(devnet)
    expect(transact).not.toHaveBeenCalled()
  })
})

describe('MWA rejected tokens never wedge a session', () => {
  it.each([-2, -32602])(
    'reauthorize failing with protocol code %i drops the token and authorizes afresh',
    async (code) => {
      await backend.connect(mainnet)
      wallet.authorize.mockClear()
      wallet.authorize.mockRejectedValueOnce(protocolError(code))
      await backend.signAndSendTransactions(devnet, [txBytes])
      expect(wallet.authorize.mock.calls.map((c) => c[0])).toEqual([
        { identity, chain: 'solana:mainnet', auth_token: TOKEN },
        { identity, chain: 'solana:mainnet' },
      ])
      expect(wallet.signAndSendTransactions).toHaveBeenCalled()
    },
  )

  it.each([
    ['a declined request (-3)', protocolError(-3), WalletRejectedError],
    ['a transport error', adapterError('ERROR_SESSION_CLOSED'), WalletUnavailableError],
  ])('%s during reauthorize clears the token before rethrowing', async (_l, err, type) => {
    await backend.connect(devnet)
    wallet.authorize.mockClear()
    wallet.authorize.mockRejectedValueOnce(err)
    await expect(backend.connect(devnet)).rejects.toBeInstanceOf(type)
    expect(wallet.authorize).toHaveBeenCalledTimes(1)
    expect(store.data.has('solana:devnet')).toBe(false)
  })
})

describe('MWA pins the signing wallet', () => {
  const OTHER = new Uint8Array(32).fill(8)
  const authorizedAs = (pubkey: Uint8Array, wallet_uri_base = 'https://fakewallet.example') =>
    ({ accounts: [{ address: Base64.fromUint8Array(pubkey) }], auth_token: TOKEN, wallet_uri_base }) as never

  it('targets the cached wallet base URI (https only) instead of the chooser', async () => {
    await backend.connect(devnet)
    expect(transact.mock.calls[0][1]).toBeUndefined()
    await backend.signAndSendTransactions(devnet, [txBytes])
    expect(transact.mock.calls[1][1]).toEqual({ baseUri: 'https://fakewallet.example' })
    // A first mainnet session reuses the wallet signed in on devnet.
    await backend.signAndSendTransactions(mainnet, [txBytes])
    expect(transact.mock.calls[2][1]).toEqual({ baseUri: 'https://fakewallet.example' })
  })

  it('a non-https base URI is ignored', async () => {
    wallet.authorize.mockResolvedValueOnce(authorizedAs(PUBKEY, 'fakewallet://x'))
    await backend.connect(devnet)
    await backend.signAndSendTransactions(devnet, [txBytes])
    expect(transact.mock.calls[1][1]).toBeUndefined()
  })

  it('a pinned wallet that is gone falls back to the chooser', async () => {
    await backend.connect(devnet)
    transact.mockRejectedValueOnce(adapterError('ERROR_WALLET_NOT_FOUND'))
    await backend.signAndSendTransactions(devnet, [txBytes])
    expect(transact.mock.calls.slice(1).map((c) => c[1])).toEqual([
      { baseUri: 'https://fakewallet.example' },
      undefined,
    ])
    expect(wallet.signAndSendTransactions).toHaveBeenCalledTimes(1)
  })

  it('a different account than the signed-in one is refused and not stored', async () => {
    await backend.connect(devnet)
    wallet.authorize.mockResolvedValueOnce(authorizedAs(OTHER))
    await expect(backend.signAndSendTransactions(mainnet, [txBytes])).rejects.toThrow(
      'Switch back to the wallet you signed in with.',
    )
    expect(wallet.signAndSendTransactions).not.toHaveBeenCalled()
    expect(store.data.has('solana:mainnet')).toBe(false)
  })

  it('honours an explicit expected address (the signed-in wallet)', async () => {
    await expect(
      backend.signAndSendTransactions({ ...devnet, expectedAddress: getBase58Decoder().decode(OTHER) }, [txBytes]),
    ).rejects.toThrow('Switch back to the wallet you signed in with.')
    await expect(
      backend.signAndSendTransactions({ ...devnet, expectedAddress: ADDRESS }, [txBytes]),
    ).resolves.toHaveLength(1)
  })
})

describe('MWA session end failures', () => {
  it('a transaction that was sent is returned even if closing the session fails (no double buy)', async () => {
    transact.mockImplementationOnce(async (cb: (w: unknown) => Promise<unknown>) => {
      await cb(wallet)
      throw adapterError('Failed to end session')
    })
    await expect(backend.signAndSendTransactions(mainnet, [txBytes])).resolves.toEqual([new Uint8Array(64).fill(5)])
    expect(wallet.signAndSendTransactions).toHaveBeenCalledTimes(1)
    expect(transact).toHaveBeenCalledTimes(1)
  })

  it('a failure before the request finished still surfaces', async () => {
    wallet.signAndSendTransactions.mockRejectedValueOnce(protocolError(-4, 'not submitted'))
    await expect(backend.signAndSendTransactions(mainnet, [txBytes])).rejects.toBeInstanceOf(WalletUnavailableError)
  })
})

describe('mapMwaError', () => {
  it.each([
    [protocolError(-1), WalletRejectedError],
    [protocolError(-3), WalletRejectedError],
    [protocolError(-4), WalletUnavailableError],
    [adapterError('ERROR_ASSOCIATION_CANCELLED'), WalletRejectedError],
    [adapterError('Session not established: Local association cancelled by user'), WalletRejectedError],
    [adapterError('ERROR_SESSION_TIMEOUT'), WalletUnavailableError],
    [adapterError('Timed out waiting for local association to be ready'), WalletUnavailableError],
    [new Error('boom'), WalletUnavailableError],
  ])('%s', (err, type) => {
    expect(mapMwaError(err)).toBeInstanceOf(type)
  })

  it('unknown failures get friendly copy; the raw text only goes to the log', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mapped = mapMwaError(adapterError('ERROR_SESSION_TIMEOUT', 'socket blew up at 0x1f'))
    expect(mapped).toBeInstanceOf(WalletUnavailableError)
    expect(mapped.message).toMatch(/^Couldn't reach your wallet\. Try again\./)
    expect(JSON.stringify(warn.mock.calls)).toContain('socket blew up at 0x1f')
    warn.mockRestore()
  })

  it('no wallet installed gets the install hint as the toast text', () => {
    const mapped = mapMwaError(adapterError('ERROR_WALLET_NOT_FOUND', 'Found no installed wallet'))
    expect(mapped).toBeInstanceOf(WalletUnavailableError)
    expect(mapped.message).toBe('No Solana wallet found. Install Phantom, Solflare or another Solana wallet.')
  })
})

describe('auth_token stays out of logs', () => {
  const spies: ReturnType<typeof vi.spyOn>[] = []
  afterEach(() => spies.splice(0).forEach((s) => s.mockRestore()))

  it('never reaches console during connect, sign, reauthorize or disconnect', async () => {
    for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) spies.push(vi.spyOn(console, k))
    await backend.connect(devnet)
    await backend.signAndSendTransactions(devnet, [txBytes])
    wallet.authorize.mockRejectedValueOnce(protocolError(-1))
    await backend.connect(devnet)
    await backend.disconnect(devnet)
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(TOKEN)
  })
})

describe('no pause after an approved authorize', () => {
  it('signs right after a fresh authorize (RN timers stop while the wallet is in front)', async () => {
    pause.mockClear()
    await backend.signAndSendTransactions(devnet, [txBytes])
    expect(wallet.authorize).toHaveBeenCalled()
    expect(wallet.signTransactions).toHaveBeenCalledTimes(1)
    expect(pause).not.toHaveBeenCalled()
  })
})

describe('sign, then broadcast ourselves', () => {
  it('asks the wallet only to sign, then submits the signed bytes on the session chain', async () => {
    submit.mockClear()
    const sigs = await backend.signAndSendTransactions(mainnet, [txBytes])
    expect(wallet.signTransactions).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith('solana:mainnet', expect.any(Uint8Array))
    expect(sigs).toEqual([new Uint8Array(64).fill(5)])
  })

  it('feePayerSignature reads the first 64-byte signature after the count', () => {
    const wire = new Uint8Array([1, ...new Uint8Array(64).fill(3), 9, 9])
    expect(feePayerSignature(wire)).toEqual(new Uint8Array(64).fill(3))
  })
})

describe('Flirt (devnet) keeps the signed-in account', () => {
  it('reuses the sign-in token for a devnet date instead of a fresh devnet authorize', async () => {
    await backend.connect(mainnet) // sign-in chain token cached
    wallet.authorize.mockClear()
    submit.mockClear()
    await backend.signAndSendTransactions({ ...devnet, expectedAddress: ADDRESS }, [txBytes])
    expect(wallet.authorize.mock.calls.map((c) => c[0])).toEqual([
      { identity, chain: 'solana:mainnet', auth_token: TOKEN },
    ])
    expect(submit).toHaveBeenCalledWith('solana:devnet', expect.any(Uint8Array))
  })
})

describe('MWA wallet switch', () => {
  function walletFor(fill: number, name: string, uri: string) {
    const pk = new Uint8Array(32).fill(fill)
    const w = fakeWallet()
    w.authorize.mockImplementation(async () => ({
      accounts: [{ address: Base64.fromUint8Array(pk), label: name }],
      auth_token: `${name}-token`,
      wallet_uri_base: uri,
    }))
    return { w, address: getBase58Decoder().decode(pk) }
  }

  it('Fake -> disconnect -> Phantom: signs with Phantom even when the caller still holds the Fake address', async () => {
    const fake = walletFor(1, 'Fake', 'https://fake.example')
    const phantom = walletFor(2, 'Phantom', 'https://phantom.example')
    let chosen = fake.w
    transact.mockImplementation(async (cb: (w: unknown) => Promise<unknown>) => cb(chosen))
    await backend.connect(mainnet)
    await backend.disconnect(mainnet)
    chosen = phantom.w
    await backend.connect(mainnet)

    // A screen that had not caught up after the switch still passes the Fake Wallet's address.
    const result = await backend.session({ ...mainnet, expectedAddress: fake.address }, async () => 'signed')
    expect(result).toBe('signed')
    expect(store.data.get('solana:mainnet')?.accounts[0].address).toBe(phantom.address)
  })

  it('a wallet answering with an account other than the signed-in one is still refused', async () => {
    const phantom = walletFor(2, 'Phantom', 'https://phantom.example')
    const other = walletFor(3, 'Other', 'https://phantom.example')
    transact.mockImplementation(async (cb: (w: unknown) => Promise<unknown>) => cb(phantom.w))
    await backend.connect(mainnet)
    transact.mockImplementation(async (cb: (w: unknown) => Promise<unknown>) => cb(other.w))
    await expect(backend.session(mainnet, async () => 'signed')).rejects.toBeInstanceOf(WalletUnavailableError)
  })
})
