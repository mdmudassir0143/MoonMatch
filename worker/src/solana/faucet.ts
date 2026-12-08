import { FAUCET } from '@moonmatch/shared';
import bs58 from 'bs58';


import type { Env } from '../env';
import { rpc } from './rpc';

const LAMPORTS_PER_SOL = 1_000_000_000;

export interface FaucetChain {
  getBalance(wallet: string): Promise<number>; // lamports
  sendTransfer(wallet: string, lamports: number): Promise<string>; // signature
}

export type FaucetResult =
  | { sent: true; signature: string }
  | { sent: false; reason: 'balance_ok' | 'cooldown' };

export function defaultFaucetChain(env: Env): FaucetChain {
  return {
    async getBalance(wallet) {
      const { PublicKey } = await import('@solana/web3.js');
      return (await rpc(env, 'devnet')).getBalance(new PublicKey(wallet));
    },
    async sendTransfer(wallet, lamports) {
      const { Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } = await import(
        '@solana/web3.js'
      );
      const conn = await rpc(env, 'devnet');
      const payer = Keypair.fromSecretKey(bs58.decode(env.DEVNET_FAUCET_SECRET_KEY));
      const tx = new Transaction().add(
        SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: new PublicKey(wallet), lamports }),
      );
      return sendAndConfirmTransaction(conn, tx, [payer]);
    },
  };
}

/** Throws if the chain is unreachable or the transfer fails (caller maps to 503). */
export async function requestFaucet(env: Env, wallet: string, chain: FaucetChain): Promise<FaucetResult> {
  const balance = await chain.getBalance(wallet);
  if (balance >= FAUCET.minBalanceSol * LAMPORTS_PER_SOL) return { sent: false, reason: 'balance_ok' };

  const now = Date.now();
  const since = now - FAUCET.cooldownHours * 3600_000;
  // Atomic claim before sending: concurrent requests cannot both pass the cooldown check.
  const claim = await env.DB.prepare(
    'INSERT INTO faucet_drops (wallet, at) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM faucet_drops WHERE wallet = ? AND at > ?)',
  )
    .bind(wallet, now, wallet, since)
    .run();
  if (!claim.meta.changes) return { sent: false, reason: 'cooldown' };

  try {
    const signature = await chain.sendTransfer(wallet, Math.round(FAUCET.dropSol * LAMPORTS_PER_SOL));
    return { sent: true, signature };
  } catch (err) {
    await env.DB.prepare('DELETE FROM faucet_drops WHERE wallet = ? AND at = ?').bind(wallet, now).run();
    throw err;
  }
}
