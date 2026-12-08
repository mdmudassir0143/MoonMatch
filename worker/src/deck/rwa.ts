/** Premium (+) or discount (-) of the onchain token vs. its reference asset price, in percent. */
export function premiumPct(tokenPriceUsd: number, referencePriceUsd: number): number {
  return Math.round((tokenPriceUsd / referencePriceUsd - 1) * 100 * 100) / 100;
}
