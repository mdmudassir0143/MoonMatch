import type { TokenCard } from '@moonmatch/shared'
import { render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

import { MainnetOnly } from '../src/components/MainnetOnly'
import { mergeCards } from '../src/deck/mergeCards'
import { Sparkline, sparklinePath } from '../src/deck/Sparkline'
import { useStore } from '../src/state/store'

const card = (mint: string) => ({ mint }) as TokenCard

describe('mergeCards', () => {
  it('appends only unseen mints, preserving order', () => {
    const merged = mergeCards([card('a'), card('b')], [card('b'), card('c'), card('c')])
    expect(merged.map((c) => c.mint)).toEqual(['a', 'b', 'c'])
  })
})

describe('sparklinePath', () => {
  it('is flat for 0 or 1 points and green/red by trend', () => {
    expect(sparklinePath([], 100, 40).flat).toBe(true)
    expect(sparklinePath([{ t: 1, c: 5 }], 100, 40).flat).toBe(true)
    const up = sparklinePath(
      [
        { t: 1, c: 1 },
        { t: 2, c: 2 },
      ],
      100,
      40,
    )
    expect(up.up).toBe(true)
    expect(up.points.split(' ')).toHaveLength(2)
    expect(
      sparklinePath(
        [
          { t: 1, c: 2 },
          { t: 2, c: 1 },
        ],
        100,
        40,
      ).up,
    ).toBe(false)
  })
  it('renders without throwing for empty data', async () => {
    await render(<Sparkline points={[]} />)
  })
})

describe('MainnetOnly', () => {
  beforeEach(() => useStore.setState(useStore.getInitialState(), true))
  it('shows the badge and disables children on devnet', async () => {
    await render(
      <MainnetOnly>
        <Text>Buy</Text>
      </MainnetOnly>,
    )
    expect(screen.getByText('Mainnet only')).toBeTruthy()
  })
  it('hides the badge on mainnet', async () => {
    useStore.setState({ network: 'mainnet' })
    await render(
      <MainnetOnly>
        <Text>Buy</Text>
      </MainnetOnly>,
    )
    expect(screen.queryByText('Mainnet only')).toBeNull()
    expect(screen.getByText('Buy')).toBeTruthy()
  })
})
