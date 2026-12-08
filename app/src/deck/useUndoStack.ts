import type { TokenCard } from '@moonmatch/shared'
import { useMemo, useRef } from 'react'

const MAX = 20

/** LIFO of left-swiped (passed) cards. Right/up swipes are on-chain and never pushed here. */
/** `resetKey` (deck + filters) clears the stack when it changes, so undo never restores into another deck. */
export function useUndoStack(resetKey?: string) {
  const stack = useRef<TokenCard[]>([])
  const lastKey = useRef(resetKey)
  if (lastKey.current !== resetKey) {
    lastKey.current = resetKey
    stack.current = []
  }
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
