import {
  AccountRole,
  getAddressEncoder,
  getProgramDerivedAddress,
  address,
  type Address,
  type Instruction,
} from '@solana/kit'
import { Base64 } from 'js-base64'
import {
  decodeLikeAccount,
  LIKE_SEED,
  MOONMATCH_PROGRAM_ID,
  PROFILE_SEED,
  type DecodedLike,
  type SwipeKind,
} from '@moonmatch/shared'
import idl from '@moonmatch/shared/src/idl/moonmatch.json'
import type { Connection } from './rpc'

const PROGRAM = address(MOONMATCH_PROGRAM_ID)
const SYSTEM_PROGRAM = address('11111111111111111111111111111111')
const utf8 = (s: string) => new TextEncoder().encode(s)

function discriminator(name: string): Uint8Array {
  const ix = (idl.instructions as { name: string; discriminator: number[] }[]).find((i) => i.name === name)
  if (!ix) throw new Error(`Unknown instruction ${name}`)
  return Uint8Array.from(ix.discriminator)
}

export async function deriveProfilePda(user: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM,
    seeds: [utf8(PROFILE_SEED), getAddressEncoder().encode(user)],
  })
  return pda
}

export async function deriveLikePda(user: Address, mint: Address): Promise<Address> {
  const enc = getAddressEncoder()
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM,
    seeds: [utf8(LIKE_SEED), enc.encode(user), enc.encode(mint)],
  })
  return pda
}

export interface BuildLikeParams {
  wallet: Address
  mint: Address
  kind: SwipeKind
  profileExists: boolean
  /** The Like PDA already exists with kind 0: emit a single `upgrade_to_super` instead of `like`. */
  upgrade?: boolean
}

/**
 * Instructions for a devnet like: `init_profile` (if the profile is missing) then `like(kind)`,
 * or just `upgrade_to_super`. The wallet provider's `sendTransactions` adds fee payer and blockhash.
 */
export async function buildLikeTx(p: BuildLikeParams): Promise<Instruction[]> {
  const profile = await deriveProfilePda(p.wallet)
  const like = await deriveLikePda(p.wallet, p.mint)

  if (p.upgrade) {
    return [
      {
        programAddress: PROGRAM,
        accounts: [
          { address: p.wallet, role: AccountRole.READONLY_SIGNER },
          { address: p.mint, role: AccountRole.READONLY },
          { address: profile, role: AccountRole.WRITABLE },
          { address: like, role: AccountRole.WRITABLE },
        ],
        data: discriminator('upgrade_to_super'),
      },
    ]
  }

  const out: Instruction[] = []
  if (!p.profileExists) {
    out.push({
      programAddress: PROGRAM,
      accounts: [
        { address: p.wallet, role: AccountRole.WRITABLE_SIGNER },
        { address: profile, role: AccountRole.WRITABLE },
        { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      ],
      data: discriminator('init_profile'),
    })
  }
  const data = new Uint8Array(9)
  data.set(discriminator('like'), 0)
  data[8] = p.kind === 'super' ? 1 : 0
  out.push({
    programAddress: PROGRAM,
    accounts: [
      { address: p.wallet, role: AccountRole.WRITABLE_SIGNER },
      { address: p.mint, role: AccountRole.READONLY },
      { address: profile, role: AccountRole.WRITABLE },
      { address: like, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data,
  })
  return out
}

export interface LikeState {
  profileExists: boolean
  like: DecodedLike | null
}

/** One RPC round trip: does the user's Profile exist, and is there a Like for this mint? */
export async function fetchLikeState(rpc: Connection, wallet: Address, mint: Address): Promise<LikeState> {
  const [profile, like] = await Promise.all([deriveProfilePda(wallet), deriveLikePda(wallet, mint)])
  const { value } = await rpc.getMultipleAccounts([profile, like], { encoding: 'base64' }).send()
  const likeAcc = value[1]
  return {
    profileExists: value[0] !== null,
    like: likeAcc ? decodeLikeAccount(Base64.toUint8Array(likeAcc.data[0])) : null,
  }
}
