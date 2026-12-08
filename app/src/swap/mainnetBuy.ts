import type { SwipeKind, TokenCard } from '@moonmatch/shared'

/**
 * Mainnet right/up swipe. Task 19 replaces this with the real Jupiter buy flow; until then it
 * does nothing and the card returns to the deck (no fake success).
 */
export async function mainnetBuy(_card: TokenCard, _kind: SwipeKind): Promise<'advance' | 'return'> {
  return 'return'
}
