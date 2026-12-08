import { fireEvent, screen } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

import { ConfirmSheet } from '../src/swap/ConfirmSheet'

const quote = { usd: 1, outAmount: '123.45' as string | null, symbol: 'WIF', priceImpactPct: 0.4, slippageBps: 500 }
const color = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color

describe('ConfirmSheet', () => {
  it('shows the buy copy', async () => {
    await renderWithProviders(<ConfirmSheet quote={quote} side="buy" onConfirm={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByText('You pay ~$1.00 in SOL')).toBeTruthy()
    expect(screen.getByText('You get ~123.45 WIF')).toBeTruthy()
    expect(screen.getByText('Price impact 0.4%')).toBeTruthy()
    expect(screen.getByText('Max slippage 5%')).toBeTruthy()
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('shows no amount when it is unknown', async () => {
    await renderWithProviders(
      <ConfirmSheet quote={{ ...quote, outAmount: null }} side="buy" onConfirm={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(screen.getByText('You get WIF')).toBeTruthy()
  })

  it('shows the sell copy', async () => {
    await renderWithProviders(
      <ConfirmSheet quote={{ ...quote, usd: 12.3 }} side="sell" percent={50} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(screen.getByText('You sell ~50% of your WIF')).toBeTruthy()
    expect(screen.getByText('You get ~$12.30 in SOL')).toBeTruthy()
  })

  it('shows red price impact at 6% and not at 5%', async () => {
    const { unmount } = await renderWithProviders(
      <ConfirmSheet quote={{ ...quote, priceImpactPct: 6 }} side="buy" onConfirm={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(color('Price impact 6%')).toBe('#FF3B5C')
    await unmount()
    await renderWithProviders(
      <ConfirmSheet quote={{ ...quote, priceImpactPct: 5 }} side="buy" onConfirm={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(color('Price impact 5%')).not.toBe('#FF3B5C')
  })

  it('wires confirm and cancel', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    await renderWithProviders(<ConfirmSheet quote={quote} side="buy" onConfirm={onConfirm} onCancel={onCancel} />)
    await fireEvent.press(screen.getByText('Cancel'))
    expect(onCancel).toHaveBeenCalled()
    await fireEvent.press(screen.getByText('Confirm'))
    expect(onConfirm).toHaveBeenCalled()
  })
})
