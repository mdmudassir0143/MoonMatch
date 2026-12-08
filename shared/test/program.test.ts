import { describe, it, expect } from 'vitest';
import bs58 from 'bs58';
import { decodeLikeAccount, MOONMATCH_PROGRAM_ID, PROFILE_SEED, LIKE_SEED } from '../src';

const USER = 'GsbwXfJraMomNxBcjYLcG3mxkBUiyWXAB32fGbSMQRdW';
const MINT = 'So11111111111111111111111111111111111111112';

function buildLike(kind: number, slot: bigint, ts: bigint): Uint8Array {
  const buf = new Uint8Array(8 + 32 + 32 + 1 + 8 + 8 + 1);
  const dv = new DataView(buf.buffer);
  buf.set(bs58.decode(USER), 8);
  buf.set(bs58.decode(MINT), 40);
  buf[72] = kind;
  dv.setBigUint64(73, slot, true);
  dv.setBigInt64(81, ts, true);
  buf[89] = 255;
  return buf;
}

describe('program', () => {
  it('exposes seeds and program id', () => {
    expect(PROFILE_SEED).toBe('profile');
    expect(LIKE_SEED).toBe('like');
    expect(typeof MOONMATCH_PROGRAM_ID).toBe('string');
  });

  it('decodes a Like account', () => {
    expect(decodeLikeAccount(buildLike(1, 123n, 1765000000n))).toEqual({
      user: USER,
      mint: MINT,
      kind: 1,
      slot: 123n,
      timestamp: 1765000000n,
    });
  });

  it('rejects short data and bad kind', () => {
    expect(() => decodeLikeAccount(new Uint8Array(10))).toThrow();
    expect(() => decodeLikeAccount(buildLike(2, 1n, 1n))).toThrow();
  });
});
