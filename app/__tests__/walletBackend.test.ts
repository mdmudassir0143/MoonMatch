import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getWalletBackend, resetWalletBackend, seekerBackend, selectWalletBackend } from '../src/wallet/backend'
import { mwaBackend } from '../src/wallet/mwa'
import { withWallet } from '../src/wallet/sign'

// vi.hoisted / vi.mock run before the imports above.

const m = vi.hoisted(() => ({
  availability: vi.fn(),
  configure: vi.fn(async () => {}),
  connect: vi.fn(async () => ({ accounts: [], chain: 'solana:mainnet' })),
  signAndSend: vi.fn(async () => [new Uint8Array(64).fill(1)]),
  transact: vi.fn(),
  secure: new Map<string, string>(),
}))

vi.mock('@solana-mobile/seeker-connect-react-native', () => {
  class SeekerConnectError extends Error {
    constructor(
      public code: string,
      message: string,
    ) {
      super(message)
    }
  }
  return {
    SeekerConnectError,
    SeekerConnect: {
      configure: m.configure,
      walletAvailability: m.availability,
      connect: m.connect,
      signAndSendTransactions: m.signAndSend,
    },
  }
})
vi.mock('@solana-mobile/mobile-wallet-adapter-protocol-kit', () => ({ transact: m.transact }))
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (k: string) => m.secure.get(k) ?? null),
  setItemAsync: vi.fn(async (k: string, v: string) => void m.secure.set(k, v)),
  deleteItemAsync: vi.fn(async (k: string) => void m.secure.delete(k)),
}))

const identity = { name: 'Moonmatch', uri: 'https://moonmatch.app' }
const cfg = { chain: 'solana:devnet', identity }

beforeEach(() => {
  vi.clearAllMocks()
  m.secure.clear()
  resetWalletBackend()
})

describe('wallet backend selection', () => {
  it('a certified device (Seeker) keeps Seeker Connect', async () => {
    m.availability.mockResolvedValue('certified')
    expect((await selectWalletBackend(cfg, { seeker: seekerBackend, mwa: mwaBackend })).kind).toBe('seeker')
  })

  it.each(['other', 'none'])('availability "%s" uses standard Mobile Wallet Adapter', async (a) => {
    m.availability.mockResolvedValue(a)
    expect((await selectWalletBackend(cfg, { seeker: seekerBackend, mwa: mwaBackend })).kind).toBe('mwa')
  })

  it('Seeker Connect failing to answer falls back to MWA', async () => {
    m.availability.mockRejectedValue(new Error('not linked'))
    expect((await getWalletBackend(cfg)).kind).toBe('mwa')
  })

  it('Seeker Connect taking too long to answer counts as not a Seeker', async () => {
    m.availability.mockImplementation(() => new Promise(() => {}))
    const picked = await selectWalletBackend(cfg, { seeker: seekerBackend, mwa: mwaBackend }, 20)
    expect(picked.kind).toBe('mwa')
  })

  it('the default availability timeout is 3 s', async () => {
    const { AVAILABILITY_TIMEOUT_MS } = await import('../src/wallet/backend')
    expect(AVAILABILITY_TIMEOUT_MS).toBe(3000)
  })

  it('asks the device once per run', async () => {
    m.availability.mockResolvedValue('certified')
    await getWalletBackend(cfg)
    await getWalletBackend(cfg)
    expect(m.availability).toHaveBeenCalledTimes(1)
  })
})

describe('withWallet routes to the active backend on the explicit chain', () => {
  it('Seeker: configures the requested chain, connects, then hands Seeker Connect to the callback', async () => {
    m.availability.mockResolvedValue('certified')
    const sig = await withWallet({ identity }, 'mainnet', (c) => c.signAndSendTransactions([new Uint8Array([1])]))
    expect(m.configure).toHaveBeenLastCalledWith({ chain: 'solana:mainnet', identity })
    expect(m.connect).toHaveBeenCalled()
    expect(sig).toEqual([new Uint8Array(64).fill(1)])
    expect(m.transact).not.toHaveBeenCalled()
  })

  it('non-Seeker: opens an MWA session authorized on the sign-in chain', async () => {
    m.availability.mockResolvedValue('other')
    const wallet = {
      authorize: vi.fn(async () => ({
        accounts: [{ address: 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=' }],
        auth_token: 't',
        wallet_uri_base: 'x',
      })),
    }
    m.transact.mockImplementation(async (cb: (w: unknown) => unknown) => cb(wallet))
    const out = await withWallet({ identity }, 'devnet', async () => 'done')
    expect(out).toBe('done')
    expect(wallet.authorize).toHaveBeenCalledWith({ identity, chain: 'solana:mainnet' })
    expect(m.connect).not.toHaveBeenCalled()
  })

  it('non-Seeker: signs only with the signed-in account', async () => {
    m.availability.mockResolvedValue('other')
    const wallet = {
      authorize: vi.fn(async () => ({
        accounts: [{ address: 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=' }],
        auth_token: 't',
        wallet_uri_base: 'x',
      })),
    }
    m.transact.mockImplementation(async (cb: (w: unknown) => unknown) => cb(wallet))
    const fn = vi.fn(async () => 'done')
    await expect(
      withWallet(
        { identity, account: { address: '11111111111111111111111111111112' as never, label: 'x' } },
        'devnet',
        fn,
      ),
    ).rejects.toThrow('Switch back to the wallet you signed in with.')
    expect(fn).not.toHaveBeenCalled()
  })

  it('non-Seeker: no wallet installed surfaces the install hint', async () => {
    m.availability.mockResolvedValue('none')
    m.transact.mockRejectedValue(
      Object.assign(new Error('Found no installed wallet'), {
        name: 'SolanaMobileWalletAdapterError',
        code: 'ERROR_WALLET_NOT_FOUND',
      }),
    )
    await expect(withWallet({ identity }, 'devnet', async () => 1)).rejects.toThrow(
      'No Solana wallet found. Install Phantom, Solflare or another Solana wallet.',
    )
  })

  it('non-Seeker: a wallet that refuses devnet ("Incorrect mode") gets the Testnet Mode hint on Flirt', async () => {
    m.availability.mockResolvedValue('none')
    m.transact.mockRejectedValue(
      Object.assign(new Error('Incorrect mode'), { name: 'SolanaMobileWalletAdapterProtocolError', code: -1 }),
    )
    await expect(withWallet({ identity }, 'devnet', async () => 1)).rejects.toThrow(/Testnet Mode/)
  })

  it('non-Seeker: the same refusal on mainnet keeps the wallet message (no devnet hint)', async () => {
    m.availability.mockResolvedValue('none')
    m.transact.mockRejectedValue(
      Object.assign(new Error('Incorrect mode'), { name: 'SolanaMobileWalletAdapterProtocolError', code: -1 }),
    )
    await expect(withWallet({ identity }, 'mainnet', async () => 1)).rejects.not.toThrow(/Testnet Mode/)
  })

  it('signs in on mainnet: the first configured network is solana:mainnet', async () => {
    const { AppConfig } = await import('../constants/app-config')
    expect(AppConfig.networks[0].id).toBe('solana:mainnet')
  })
})
