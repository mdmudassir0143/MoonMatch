import bs58 from 'bs58';

export const MOONMATCH_PROGRAM_ID = '6d11ECzTs4nAueug1njiebh5AT17tao4DfDTekE1uuU9';
export const PROFILE_SEED = 'profile';
export const LIKE_SEED = 'like';

export interface DecodedLike {
  user: string;
  mint: string;
  kind: 0 | 1;
  slot: bigint;
  timestamp: bigint;
}

// 8 discriminator + 32 user + 32 mint + 1 kind + 8 slot + 8 timestamp + 1 bump
const LIKE_ACCOUNT_SIZE = 90;

export function decodeLikeAccount(data: Uint8Array): DecodedLike {
  if (data.length < LIKE_ACCOUNT_SIZE) {
    throw new Error(`Like account too short: ${data.length} < ${LIKE_ACCOUNT_SIZE}`);
  }
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const kind = data[72];
  if (kind !== 0 && kind !== 1) throw new Error(`Invalid Like kind: ${kind}`);
  return {
    user: bs58.encode(data.subarray(8, 40)),
    mint: bs58.encode(data.subarray(40, 72)),
    kind,
    slot: dv.getBigUint64(73, true),
    timestamp: dv.getBigInt64(81, true),
  };
}
