import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { address, type Address } from '@solana/kit'
import { MOONMATCH_PROGRAM_ID } from '@moonmatch/shared'
import { buildLikeTx, deriveLikePda, deriveProfilePda } from '../src/solana/likeTx'

const disc = (name: string) => Array.from(createHash('sha256').update(`global:${name}`).digest().subarray(0, 8))
const wallet = address('11111111111111111111111111111112') as Address
const mint = address('So11111111111111111111111111111111111111112') as Address

describe('buildLikeTx', () => {
  it('prepends init_profile when the profile is missing', async () => {
    const ix = await buildLikeTx({ wallet, mint, kind: 'like', profileExists: false })
    expect(ix).toHaveLength(2)
    expect(Array.from(ix[0].data!)).toEqual(disc('init_profile'))
    expect(Array.from(ix[1].data!.subarray(0, 8))).toEqual(disc('like'))
    expect(ix.every((i) => i.programAddress === MOONMATCH_PROGRAM_ID)).toBe(true)
  })

  it('has only like when the profile exists, with kind byte 0 / 1', async () => {
    const like = await buildLikeTx({ wallet, mint, kind: 'like', profileExists: true })
    const sup = await buildLikeTx({ wallet, mint, kind: 'super', profileExists: true })
    expect(like).toHaveLength(1)
    expect(like[0].data![8]).toBe(0)
    expect(sup[0].data![8]).toBe(1)
    expect(sup[0].data).toHaveLength(9)
  })

  it('passes accounts in IDL order: user, mint, profile, like, system', async () => {
    const [ix] = await buildLikeTx({ wallet, mint, kind: 'like', profileExists: true })
    expect(ix.accounts!.map((a) => a.address)).toEqual([
      wallet,
      mint,
      await deriveProfilePda(wallet),
      await deriveLikePda(wallet, mint),
      '11111111111111111111111111111111',
    ])
  })

  it('upgrade emits a single upgrade_to_super instruction', async () => {
    const ix = await buildLikeTx({ wallet, mint, kind: 'super', profileExists: true, upgrade: true })
    expect(ix).toHaveLength(1)
    expect(Array.from(ix[0].data!)).toEqual(disc('upgrade_to_super'))
    expect(ix[0].accounts!.map((a) => a.address)).toEqual([
      wallet,
      mint,
      await deriveProfilePda(wallet),
      await deriveLikePda(wallet, mint),
    ])
  })
})
