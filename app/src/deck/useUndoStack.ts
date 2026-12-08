import type { TokenCard } from '@moonmatch/shared'
import { useMemo, useRef } from 'react'

const MAX = 20

/** LIFO of left-swiped (passed) cards. Right/up swipes are on-chain and never pushed here. */
export function useUndoStack() {
  const stack = useRef<TokenCard[]>([])
  return useMemo(
    () => ({
      pushLeft(card: TokenCard) {
        stack.current.push(card)
        if (stack.current.length > MAX) stack.current.shift()
      },
      popLeft(): TokenCard | null {
        return stack.current.pop() ?? null
      },
    }),
    [],
  )
}
