import { render } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import TabsLayout from '../app/(tabs)/_layout'

const m = vi.hoisted(() => ({
  screens: [] as { name: string; title?: string }[],
  icons: [] as ((p: { focused: boolean; color: string; size: number }) => unknown)[],
}))

vi.mock('expo-router', () => {
  function Tabs({ children }: { children: ReactNode }) {
    return <>{children}</>
  }
  Tabs.Screen = function Screen({
    name,
    options,
  }: {
    name: string
    options?: { title?: string; tabBarIcon?: (p: { focused: boolean; color: string; size: number }) => unknown }
  }) {
    m.screens.push({ name, title: options?.title })
    if (options?.tabBarIcon) m.icons.push(options.tabBarIcon)
    return null
  }
  return { Tabs }
})

describe('tab bar', () => {
  it('lists Deck · Top Picks · Matches · Hall of Flames · Me in order', async () => {
    m.screens = []
    await render(<TabsLayout />)
    expect(m.screens).toEqual([
      { name: 'index', title: 'Deck' },
      { name: 'picks', title: 'Top Picks' },
      { name: 'matches', title: 'Matches' },
      { name: 'leaderboard', title: 'Hall of Flames' },
      { name: 'profile', title: 'Me' },
    ])
  })

  it('tab icons take the colour the tab bar passes in (no hook inside the render function)', async () => {
    m.icons = []
    await render(<TabsLayout />)
    expect(m.icons).toHaveLength(5)
    const el = m.icons[0]({ focused: true, color: '#ABCDEF', size: 26 }) as { props: { color: string; size: number } }
    expect(el.props.color).toBe('#ABCDEF')
    expect(el.props.size).toBe(26)
  })
})
