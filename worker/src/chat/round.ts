export type RoundKind = 'price' | 'pct' | 'usd' | 'int';

const sig4 = (n: number) => Number(n.toPrecision(4));

/**
 * Rounds a number the way a person would say it, so the model never parrots raw floats.
 * price: 4 significant digits (whole dollars from $1000 up); pct: 1 decimal;
 * usd: whole dollars from $1 up, else 4 significant digits; int: whole number.
 */
export function roundForPrompt(n: number | null | undefined, kind: RoundKind): number | null {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  let out: number;
  switch (kind) {
    case 'pct':
      out = Math.round(n * 10) / 10;
      break;
    case 'int':
      out = Math.round(n);
      break;
    case 'usd':
      out = Math.abs(n) >= 1 ? Math.round(n) : sig4(n);
      break;
    default:
      out = Math.abs(n) >= 1000 ? Math.round(n) : sig4(n);
  }
  return out === 0 ? 0 : out; // normalise -0
}
