import { FAUCET } from '@moonmatch/shared';
import bs58 from 'bs58';
import type { Env } from '../env';
import { rpc } from './rpc';

const LAMPORTS_PER_SOL = 1_000_000_000;
/** Global cap on drops per UTC day, across all wallets (protects the faucet wallet from draining). */
export const FAUCET_DAILY_CAP = 200;
const CONFIRM_TIMEOUT_MS = 20_000;
const CONFIRM_POLL_MS = 1_000;

export type ConfirmResult = 'confirmed' | 'failed' | 'timeout';

export interface FaucetChain {
  getBalance(wallet: string): Promise<number>; // lamports
  /** Signs and submits the transfer; resolves with the signature once the RPC accepted it. Throws if not sent. */
  sendTransfer(wallet: string, lamports: number): Promise<string>;
  /** Polls the signature until 'confirmed' (or failed / timeout). */
  confirm(signature: string): Promise<ConfirmResult>;
}

export type FaucetResult =
  | { sent: true; signature: string }
  | { sent: false; reason: 'balance_ok' | 'cooldown' };

export class FaucetCapError extends Error {
  constructor() {
    super('faucet daily cap reached');
    this.name = 'FaucetCapError';
  }
}

/** DEVNET_FAUCET_SECRET_KEY as base58 or as a solana-keygen JSON byte array ("[12,34,...]"); 64 bytes. */
export function parseFaucetSecretKey(raw: string): Uint8Array {
  const s = (raw ?? '').trim();
  let bytes: Uint8Array;
  if (s.startsWith('[')) {
    const arr: unknown = JSON.parse(s);
    if (!Array.isArray(arr) || !arr.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      throw new Error('DEVNET_FAUCET_SECRET_KEY: JSON must be an array of bytes');
    }
    bytes = Uint8Array.from(arr as number[]);
  } else {
    bytes = bs58.decode(s);
  }
  if (bytes.length !== 64) throw new Error('DEVNET_FAUCET_SECRET_KEY: expected a 64-byte secret key');
  return bytes;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function defaultFaucetChain(env: Env): FaucetChain {
  return {
    async getBalance(wallet) {
      const { PublicKey } = await import('@solana/web3.js');
      return (await rpc(env, 'devnet')).getBalance(new PublicKey(wallet));
    },
    async sendTransfer(wallet, lamports) {
      // sendRawTransaction + HTTP polling (no websocket subscription, which is unreliable on Workers).
      const { Keypair, PublicKey, SystemProgram, Transaction } = await import('@solana/web3.js');
      const conn = await rpc(env, 'devnet');
      const payer = Keypair.fromSecretKey(parseFaucetSecretKey(env.DEVNET_FAUCET_SECRET_KEY));
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
      const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight }).add(
        SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: new PublicKey(wallet), lamports }),
      );
      tx.sign(payer);
      return conn.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed', maxRetries: 3 });
    },
    async confirm(signature) {
      const conn = await rpc(env, 'devnet');
      const deadline = Date.now() + CONFIRM_TIMEOUT_MS;
      while (Date.now() < deadline) {
        try {
          const { value } = await conn.getSignatureStatuses([signature]);
          const st = value[0];
          if (st?.err) return 'failed';
          if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) return 'confirmed';
        } catch {
          // transient RPC error: keep polling until the deadline
        }
        await sleep(CONFIRM_POLL_MS);
      }
      return 'timeout';
    },
  };
}

/**
 * Throws if the chain is unreachable, the transfer fails, or the global daily cap is reached (caller maps to 503).
 * Once the transfer was submitted the drop is kept even if confirmation times out (the app polls the balance).
 */
export async function requestFaucet(env: Env, wallet: string, chain: FaucetChain): Promise<FaucetResult> {
  const balance = await chain.getBalance(wallet);
  if (balance >= FAUCET.minBalanceSol * LAMPORTS_PER_SOL) return { sent: false, reason: 'balance_ok' };

  const now = Date.now();
  const since = now - FAUCET.cooldownHours * 3600_000;
  const dayStart = new Date(now).setUTCHours(0, 0, 0, 0);
  // Atomic claim before sending: concurrent requests cannot both pass the cooldown or the global cap.
  const claim = await env.DB.prepare(
    `INSERT INTO faucet_drops (wallet, at) SELECT ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM faucet_drops WHERE wallet = ? AND at > ?)
       AND (SELECT COUNT(*) FROM faucet_drops WHERE at >= ?) < ?`,
  )
    .bind(wallet, now, wallet, since, dayStart, FAUCET_DAILY_CAP)
    .run();
  if (!claim.meta.changes) {
    const recent = await env.DB.prepare('SELECT 1 AS x FROM faucet_drops WHERE wallet = ? AND at > ?')
      .bind(wallet, since)
      .first();
    if (recent) return { sent: false, reason: 'cooldown' };
    throw new FaucetCapError();
  }

  const release = () => env.DB.prepare('DELETE FROM faucet_drops WHERE wallet = ? AND at = ?').bind(wallet, now).run();
  let signature: string;
  try {
    signature = await chain.sendTransfer(wallet, Math.round(FAUCET.dropSol * LAMPORTS_PER_SOL));
  } catch (err) {
    await release();
    throw err;
  }
  let status: ConfirmResult;
  try {
    status = await chain.confirm(signature);
  } catch {
    status = 'timeout';
  }
  if (status === 'failed') {
    await release();
    throw new Error('faucet transfer failed on-chain');
  }
  return { sent: true, signature };
}
