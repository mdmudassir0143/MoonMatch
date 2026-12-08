import { ALLOWANCE } from '@moonmatch/shared';
import bs58 from 'bs58';
import type { Env } from '../env';
import { rpc } from './rpc';
import { kvPut } from '../kv';

// Sources (Solana Mobile docs):
//  - SKR mint:  https://docs.solanamobile.com/solana-mobile-stack/skr
//  - SGT group: https://docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token
//  - SGT verification algorithm mirrored from @solana-mobile/skr-genesis-token
//    (https://github.com/solana-mobile/skr-js/tree/main/packages/skr-genesis-token):
//    a Token-2022 mint whose TokenGroupMember.group AND MetadataPointer.metadataAddress both equal the SGT group.
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3';
export const SGT_COLLECTION = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'; // group + metadata address
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

export interface Perks {
  verifiedSeeker: boolean;
  skrHolder: boolean;
}

export interface PerksChain {
  getSkrBalance(wallet: string): Promise<number>; // UI amount of SKR
  hasSgt(wallet: string): Promise<boolean>;
}

const PERKS_TTL_SECONDS = 3600;

/** Pure decode of raw Token-2022 mint bytes: is it a Seeker Genesis Token mint? */
export function isSgtMintData(data: Uint8Array): boolean {
  const ACCOUNT_TYPE_OFFSET = 165;
  const EXT_START = 166;
  if (data.length < EXT_START || data[ACCOUNT_TYPE_OFFSET] !== 1) return false;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let group: string | undefined;
  let metadata: string | undefined;
  let off = EXT_START;
  while (off + 4 <= data.length) {
    const type = dv.getUint16(off, true);
    const len = dv.getUint16(off + 2, true);
    const start = off + 4;
    const end = start + len;
    if (type === 0 || end > data.length) break;
    if (type === 18 && len === 64) metadata = bs58.encode(data.subarray(start + 32, start + 64));
    else if (type === 23 && len === 72) group = bs58.encode(data.subarray(start + 32, start + 64));
    off = end;
  }
  return group === SGT_COLLECTION && metadata === SGT_COLLECTION;
}

export function defaultPerksChain(env: Env): PerksChain {
  return {
    async getSkrBalance(wallet) {
      const { PublicKey } = await import('@solana/web3.js');
      const conn = await rpc(env, 'mainnet');
      const res = await conn.getParsedTokenAccountsByOwner(new PublicKey(wallet), {
        mint: new PublicKey(SKR_MINT),
      });
      return res.value.reduce(
        (sum, a) => sum + (a.account.data.parsed?.info?.tokenAmount?.uiAmount ?? 0),
        0,
      );
    },
    async hasSgt(wallet) {
      const { PublicKey } = await import('@solana/web3.js');
      const conn = await rpc(env, 'mainnet');
      const res = await conn.getParsedTokenAccountsByOwner(new PublicKey(wallet), {
        programId: new PublicKey(TOKEN_2022_PROGRAM),
      });
      const mints = [
        ...new Set(
          res.value
            .filter((a) => a.account.data.parsed?.info?.tokenAmount?.amount !== '0')
            .map((a) => a.account.data.parsed.info.mint as string),
        ),
      ];
      for (let i = 0; i < mints.length; i += 100) {
        const infos = await conn.getMultipleAccountsInfo(mints.slice(i, i + 100).map((m) => new PublicKey(m)));
        for (const info of infos) {
          if (info && info.owner.toBase58() === TOKEN_2022_PROGRAM && isSgtMintData(info.data)) return true;
        }
      }
      return false;
    },
  };
}

/** Read-only: KV-cached perks, or null on a miss (never hits RPC). */
export async function getCachedPerks(env: Env, wallet: string): Promise<Perks | null> {
  return (await env.CACHE.get(`perks:${wallet}`, 'json')) as Perks | null;
}

export async function getPerks(env: Env, wallet: string, chain: PerksChain = defaultPerksChain(env)): Promise<Perks> {
  const key = `perks:${wallet}`;
  const cached = await env.CACHE.get(key, 'json');
  if (cached) return cached as Perks;
  const [skr, sgt] = await Promise.all([chain.getSkrBalance(wallet), chain.hasSgt(wallet)]);
  const perks: Perks = { verifiedSeeker: sgt, skrHolder: skr >= ALLOWANCE.skrThreshold };
  await kvPut(env.CACHE, key, JSON.stringify(perks), { expirationTtl: PERKS_TTL_SECONDS });
  return perks;
}

export function dailyAllowance(p: Perks): number {
  return ALLOWANCE.base + (p.skrHolder ? ALLOWANCE.skr : 0) + (p.verifiedSeeker ? ALLOWANCE.seeker : 0);
}
