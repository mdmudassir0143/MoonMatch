import { SeekerConnectError } from '@solana-mobile/seeker-connect-react-native'
import { describe, expect, it, vi } from 'vitest'
import { signIn, type WalletApi } from '../src/wallet/auth'
import { WalletRejectedError, WalletUnavailableError } from '../src/wallet/errors'

const ADDR = '11111111111111111111111111111111'
const api = () => ({
  nonce: vi.fn(async () => ({ nonce: 'abc123' })),
  verify: vi.fn(async () => ({ token: 'jwt', wallet: ADDR })),
})

function fakeWallet(over: Partial<WalletApi>): WalletApi {
  return {
    account: undefined,
    connect: vi.fn(),
    signIn: vi.fn(),
    signMessages: vi.fn(),
    ...over,
  } as unknown as WalletApi
}

describe('signIn fallback', () => {
  it('signs for the address returned by connect() when no account existed', async () => {
    const a = api()
    const sig = new Uint8Array(64).fill(7)
    const wallet = fakeWallet({
      signIn: vi.fn().mockRejectedValue(new SeekerConnectError('wallet-error', 'no sign_in_payload')),
      connect: vi.fn(async () => ({ address: ADDR, label: 'x' }) as never),
      // mimics the provider: refuses unless an explicit address is given (stale closure has no account)
      signMessages: vi.fn(async (_m: Uint8Array, address?: string) => {
        if (!address) throw new Error('Connect a wallet first')
        return sig
      }),
    })
    const out = await signIn(wallet, a)
    expect(out).toEqual({ jwt: 'jwt', wallet: ADDR })
    expect(wallet.signMessages).toHaveBeenCalledWith(expect.any(Uint8Array), ADDR)
    const text = new TextDecoder().decode((wallet.signMessages as any).mock.calls[0][0])
    expect(text).toContain('moonmatch-worker.sid31791.workers.dev wants you to sign in with your Solana account:')
    expect(text).toContain('Nonce: abc123')
    expect(a.verify).toHaveBeenCalled()
  })

  it('does not fall back on transport errors', async () => {
    const wallet = fakeWallet({
      signIn: vi.fn().mockRejectedValue(new SeekerConnectError('no-wallet-found', 'none')),
    })
    await expect(signIn(wallet, api())).rejects.toBeInstanceOf(WalletUnavailableError)
    expect(wallet.connect).not.toHaveBeenCalled()
  })

  it('maps a declined sign-in to WalletRejectedError', async () => {
    const wallet = fakeWallet({
      signIn: vi.fn().mockRejectedValue(new SeekerConnectError('authorization-declined', 'no')),
    })
    await expect(signIn(wallet, api())).rejects.toBeInstanceOf(WalletRejectedError)
  })

  it('an unknown wallet failure reaches the welcome toast as friendly copy', async () => {
    const wallet = fakeWallet({ signIn: vi.fn().mockRejectedValue(new Error('JNI exploded 0x2a')) })
    const err = await signIn(wallet, api()).catch((e: Error) => e)
    expect(err).toBeInstanceOf(WalletUnavailableError)
    expect((err as Error).message).toMatch(/^Couldn't reach your wallet\. Try again\./)
  })
})

describe('app identity', () => {
  it('is the backend origin that serves /.well-known/assetlinks.json, and SIWS uses the same host', async () => {
    const { AppConfig } = await import('../constants/app-config')
    const { SIWS_DOMAIN } = await import('../src/wallet/auth')
    expect(AppConfig.identity.uri).toBe(`https://${SIWS_DOMAIN}`)
    expect(AppConfig.identity.icon).toBe('icon.png')
  })
})
