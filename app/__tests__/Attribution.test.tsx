import { fireEvent, screen } from '@testing-library/react-native'
import { Linking } from 'react-native'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

import { ATTRIBUTION_URL, Attribution } from '../src/components/Attribution'

describe('Attribution', () => {
  it('reads "Data by" + CoinGecko logo + "CoinGecko"', async () => {
    await renderWithProviders(<Attribution />)
    expect(screen.getByText('Data by')).toBeTruthy()
    expect(screen.getByText('CoinGecko')).toBeTruthy()
    expect(screen.getByTestId('coingecko-logo')).toBeTruthy()
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('links to the CoinGecko API page', async () => {
    const open = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    await renderWithProviders(<Attribution />)
    await fireEvent.press(screen.getByRole('link'))
    expect(ATTRIBUTION_URL.startsWith('https://www.coingecko.com/en/api')).toBe(true)
    expect(open).toHaveBeenCalledWith(ATTRIBUTION_URL)
  })
})
