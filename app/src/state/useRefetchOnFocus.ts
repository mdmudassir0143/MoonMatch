import { useEffect, useRef } from 'react'

/** Calls `refetch` each time `focused` turns true again (the mount already fetches). Tabs stay mounted. */
export function useRefetchOnFocus(focused: boolean, refetch: () => unknown) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (focused) void refetch()
  }, [focused, refetch])
}
