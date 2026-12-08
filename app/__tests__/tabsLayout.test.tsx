import { render } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import TabsLayout from '../app/(tabs)/_layout'

const m = vi.hoisted(() => ({ screens: [] as { name: string; title?: string }[] }))

vi.mock('expo-router', () => {
  function Tabs({ children }: { children: ReactNode }) {
    return <>{children}</>
  }
  Tabs.Screen = function Screen({ name, options }: { name: string; options?: { title?: string } }) {
    m.screens.push({ name, title: options?.title })
    return null
  }
  return { Tabs }
})

describe('tab bar', () => {
  it('lists Deck · Top Picks · Matches · Hall of Flames · You in order', async () => {
    m.screens = []
    await render(<TabsLayout />)
    expect(m.screens).toEqual([
      { name: 'index', title: 'Deck' },
      { name: 'picks', title: 'Top Picks' },
      { name: 'matches', title: 'Matches' },
      { name: 'leaderboard', title: 'Hall of Flames' },
      { name: 'profile', title: 'You' },
    ])
  })
})
