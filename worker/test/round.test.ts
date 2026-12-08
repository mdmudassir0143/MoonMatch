import { describe, expect, it } from 'vitest';
import { roundForPrompt } from '../src/chat/round';

describe('roundForPrompt', () => {
  it('prices to 4 significant digits', () => {
    expect(roundForPrompt(0.003127603338, 'price')).toBe(0.003128);
    expect(roundForPrompt(0.019712345, 'price')).toBe(0.01971);
    expect(roundForPrompt(1.23456, 'price')).toBe(1.235);
    expect(roundForPrompt(6524.6356576981725, 'price')).toBe(6525);
    expect(roundForPrompt(123456.7, 'price')).toBe(123457);
  });
  it('percentages to 1 decimal', () => {
    expect(roundForPrompt(21.6986, 'pct')).toBe(21.7);
    expect(roundForPrompt(-0.04, 'pct')).toBe(0);
    expect(roundForPrompt(3.25, 'pct')).toBe(3.3);
  });
  it('usd to whole dollars at or above $1, 4 significant digits below', () => {
    expect(roundForPrompt(6524.6356576981725, 'usd')).toBe(6525);
    expect(roundForPrompt(1.4, 'usd')).toBe(1);
    expect(roundForPrompt(0.123456, 'usd')).toBe(0.1235);
  });
  it('counts to integers', () => {
    expect(roundForPrompt(5.6, 'int')).toBe(6);
    expect(roundForPrompt(80.2, 'int')).toBe(80);
  });
  it('passes null, NaN and Infinity through safely', () => {
    expect(roundForPrompt(null, 'usd')).toBeNull();
    expect(roundForPrompt(undefined, 'usd')).toBeNull();
    expect(roundForPrompt(Number.NaN, 'pct')).toBeNull();
    expect(roundForPrompt(Infinity, 'price')).toBeNull();
    expect(roundForPrompt(0, 'price')).toBe(0);
  });
});
