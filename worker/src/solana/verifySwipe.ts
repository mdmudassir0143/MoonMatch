import { decodeLikeAccount, MOONMATCH_PROGRAM_ID, LIKE_SEED, type SwipeKind } from '@moonmatch/shared';
import type { Env } from '../env';
import { rpc } from './rpc';

/** Normalized devnet transaction (web3-free so tests can inject fakes). */
export interface DevnetTx {
  err: unknown;
  signers: string[]; // account keys that signed
  programIds: string[]; // program ids of top-level instructions
  accountKeys: string[]; // all account keys, including loaded addresses
  blockTime: number | null; // unix seconds
}

export interface SwipeChain {
  /** Data of the Like PDA [LIKE_SEED, wallet, mint] if it exists and is owned by the program. */
  getLikeAccount(wallet: string, mint: string): Promise<{ pda: string; data: Uint8Array } | null>;
  getDevnetTx(signature: string): Promise<DevnetTx | null>;
  getMainnetTx(signature: string): Promise<ParsedTx | null>;
}

export function defaultSwipeChain(env: Env): SwipeChain {
  return {
    async getLikeAccount(wallet, mint) {
      const { PublicKey } = await import('@solana/web3.js');
      const programId = new PublicKey(MOONMATCH_PROGRAM_ID);
      const [pda] = PublicKey.findProgramAddressSync(
        [new TextEncoder().encode(LIKE_SEED), new PublicKey(wallet).toBytes(), new PublicKey(mint).toBytes()],
        programId,
      );
      const info = await (await rpc(env, 'devnet')).getAccountInfo(pda, 'confirmed');
      if (!info || info.owner.toBase58() !== MOONMATCH_PROGRAM_ID) return null;
      return { pda: pda.toBase58(), data: new Uint8Array(info.data) };
    },
    async getDevnetTx(signature) {
      const tx = await (await rpc(env, 'devnet')).getTransaction(signature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      });
      if (!tx) return null;
      const msg = tx.transaction.message;
      const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses }).keySegments().flat();
      const nSigners = msg.header.numRequiredSignatures;
      return {
        err: tx.meta?.err ?? null,
        signers: keys.slice(0, nSigners).map((k) => k.toBase58()),
        accountKeys: keys.map((k) => k.toBase58()),
        programIds: msg.compiledInstructions.map((ix) => keys[ix.programIdIndex].toBase58()),
        blockTime: tx.blockTime ?? null,
      };
    },
    async getMainnetTx(signature) {
      const tx = await (await rpc(env, 'mainnet')).getParsedTransaction(signature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      });
      return tx as unknown as ParsedTx | null;
    },
  };
}

/** Max age of a swipe transaction; stops backdated recording to dodge the daily allowance. */
export const MAX_TX_AGE_SECONDS = 1800;
export const isTooOld = (blockTime: number | null | undefined, nowSec = Math.floor(Date.now() / 1000)) =>
  blockTime == null || blockTime < nowSec - MAX_TX_AGE_SECONDS;

export type VerifyResult = { ok: true; blockTime: number | null } | { ok: false; detail: string };

export async function verifyDevnetLike(
  env: Env,
  wallet: string,
  mint: string,
  kind: SwipeKind,
  signature: string,
  chain: SwipeChain = defaultSwipeChain(env),
): Promise<VerifyResult> {
  const acct = await chain.getLikeAccount(wallet, mint);
  if (!acct) return { ok: false, detail: 'like_account_not_found' };
  const { data, pda } = acct;
  let like;
  try {
    like = decodeLikeAccount(data);
  } catch {
    return { ok: false, detail: 'like_account_invalid' };
  }
  if (like.user !== wallet) return { ok: false, detail: 'user_mismatch' };
  if (like.mint !== mint) return { ok: false, detail: 'mint_mismatch' };
  if (like.kind !== (kind === 'super' ? 1 : 0)) return { ok: false, detail: 'kind_mismatch' };

  const tx = await chain.getDevnetTx(signature);
  if (!tx) return { ok: false, detail: 'tx_not_found' };
  if (tx.err !== null && tx.err !== undefined) return { ok: false, detail: 'tx_failed' };
  if (!tx.signers.includes(wallet)) return { ok: false, detail: 'wallet_not_signer' };
  if (!tx.programIds.includes(MOONMATCH_PROGRAM_ID)) return { ok: false, detail: 'program_not_invoked' };
  if (!tx.accountKeys.includes(pda)) return { ok: false, detail: 'pda_not_in_tx' };
  if (isTooOld(tx.blockTime)) return { ok: false, detail: 'tx_too_old' };
  return { ok: true, blockTime: tx.blockTime };
}

/** Subset of web3.js ParsedTransactionWithMeta that we read (pubkeys may be PublicKey or string). */
export interface ParsedTx {
  blockTime?: number | null;
  transaction: { message: { accountKeys: { pubkey: unknown; signer: boolean }[] } };
  meta: {
    err: unknown;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBal[] | null;
    postTokenBalances?: TokenBal[] | null;
  } | null;
}
interface TokenBal {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals?: number };
}

export function verifyMainnetSwap(
  tx: ParsedTx,
  wallet: string,
  mint: string,
): { ok: boolean; side: 'buy' | 'sell'; lamportsSpent: number; tokens?: number | null } {
  const fail = { ok: false, side: 'buy' as const, lamportsSpent: 0 };
  if (!tx.meta || (tx.meta.err !== null && tx.meta.err !== undefined)) return fail;
  const keys = tx.transaction.message.accountKeys;
  const idx = keys.findIndex((k) => String(k.pubkey) === wallet);
  if (idx < 0 || !keys[idx].signer) return fail;

  const sum = (bals?: TokenBal[] | null) =>
    (bals ?? [])
      .filter((b) => b.owner === wallet && b.mint === mint)
      .reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  const delta = sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances);
  if (delta === 0n) return fail;
  const lamportsSpent = tx.meta.preBalances[idx] - tx.meta.postBalances[idx];
  // Tokens moved, in UI units, when the parsed balances carry the mint's decimals (null otherwise: never guessed).
  const decimals = [...(tx.meta.postTokenBalances ?? []), ...(tx.meta.preTokenBalances ?? [])].find(
    (b) => b.owner === wallet && b.mint === mint && typeof b.uiTokenAmount.decimals === 'number',
  )?.uiTokenAmount.decimals;
  const abs = delta < 0n ? -delta : delta;
  const tokens = typeof decimals === 'number' ? Number(abs) / 10 ** decimals : null;
  return { ok: true, side: delta > 0n ? 'buy' : 'sell', lamportsSpent, tokens };
}
