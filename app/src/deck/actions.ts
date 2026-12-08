import type { TokenCard } from '@moonmatch/shared'

export type SwipeResult = 'advance' | 'return'

/**
 * PLACEHOLDER: Task 18 replaces this with the real on-chain flow (sign memo, record swipe, buy).
 * Until then right/up swipes just advance the deck; nothing is signed and no success is claimed.
 */
export async function handleLikeSwipe(_card: TokenCard, _dir: 'right' | 'up'): Promise<SwipeResult> {
  return 'advance'
}
