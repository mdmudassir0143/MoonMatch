import { render, screen } from '@testing-library/react-native'
import { describe, expect, it, vi } from 'vitest'

vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('react-native-view-shot', () => ({ captureRef: vi.fn() }))
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }))
vi.mock('../src/components/Toast', () => ({ toast: vi.fn() }))

import { ShareCard, shareTitle, shareVariant } from '../src/share/ShareCard'

describe('ShareCard', () => {
  it('picks breakup for -12 and renders the title', async () => {
    expect(shareVariant(-12)).toBe('breakup')
    expect(shareVariant(0)).toBe('dating')
    await render(
      <ShareCard variant={shareVariant(-12)} data={{ symbol: 'WIF', imageUrl: null, changePct: -12, tasteScore: 4 }} />,
    )
    expect(screen.getByText('We broke up (-12%)')).toBeTruthy()
    // The official attribution (with the CoinGecko mark) is part of the captured card.
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
    expect(screen.getByTestId('coingecko-logo')).toBeTruthy()
    expect(screen.queryByText('Data by Coingecko API · moonmatch')).toBeNull()
  })

  it('titles round to integers', () => {
    expect(shareTitle('dating', 12.6)).toBe('Still dating, 13%')
    expect(shareTitle('match', 0)).toBe("It's a Match")
    expect(shareTitle('breakup', -40.4)).toBe('We broke up (-40%)')
  })
})
