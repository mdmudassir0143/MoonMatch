import {
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  address,
} from '@solana/kit'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ withWallet: vi.fn(), signAndSend: vi.fn() }))
vi.mock('../src/wallet/sign', () => ({ withWallet: m.withWallet }))
vi.mock('../src/solana/rpc', () => ({ connectionFor: () => ({}) }))

import { sendPrebuiltOnNetwork } from '../src/solana/sendTx'

const tx = pipe(
  createTransactionMessage({ version: 0 }),
  (t) => setTransactionMessageFeePayer(address('11111111111111111111111111111112'), t),
  (t) =>
    setTransactionMessageLifetimeUsingBlockhash(
      { blockhash: '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi' as never, lastValidBlockHeight: 1n },
      t,
    ),
  compileTransaction,
)
const bytes = new Uint8Array(getTransactionEncoder().encode(tx))

describe('sendPrebuiltOnNetwork', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.withWallet.mockImplementation((_w, _n, fn) => fn({ signAndSendTransactions: m.signAndSend }))
    m.signAndSend.mockResolvedValue([new Uint8Array(64).fill(1)])
  })

  it('signs on the explicit chain, passes the bytes untouched and returns the base58 signature', async () => {
    const sig = await sendPrebuiltOnNetwork({ identity: {} } as never, 'mainnet', bytes)
    expect(m.withWallet.mock.calls[0][1]).toBe('mainnet')
    expect(m.signAndSend).toHaveBeenCalledWith([bytes])
    expect(sig).toBe(getBase58Decoder().decode(new Uint8Array(64).fill(1)))
  })

  it('rejects bytes that are not a transaction before touching the wallet', async () => {
    await expect(
      sendPrebuiltOnNetwork({ identity: {} } as never, 'mainnet', new Uint8Array([1, 2, 3])),
    ).rejects.toThrow()
    expect(m.withWallet).not.toHaveBeenCalled()
  })
})
