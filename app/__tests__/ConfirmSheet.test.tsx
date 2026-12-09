import { act, fireEvent, screen } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})

import { ConfirmSheet, ConfirmSheetHost, PracticeConfirmSheet } from '../src/swap/ConfirmSheet'
import { requestConfirm, requestPracticeConfirm } from '../src/swap/confirmStore'
import { palettes } from '../src/theme'

// The test phone reports a light colour scheme and the theme preference defaults to System.
const colors = palettes.light

const quote = { usd: 5, outAmount: '0.00121' as string | null, symbol: 'PAXG', priceImpactPct: 0.02, slippageBps: 500 }
const date = { tier: 'dinner' as const, imageUrl: null }
const color = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color

describe('ConfirmSheet (Real date, mockup step 4)', () => {
  it('words the buy as a date with the downside in dollars', async () => {
    await renderWithProviders(
      <ConfirmSheet quote={quote} side="buy" date={date} onConfirm={vi.fn()} onCancel={vi.fn()} onChange={vi.fn()} />,
    )
    expect(screen.getByText('Dinner with PAXG')).toBeTruthy()
    expect(screen.getByText('Check the details')).toBeTruthy()
    expect(screen.getByText('You pay')).toBeTruthy()
    expect(screen.getByText('$5.00 in SOL')).toBeTruthy()
    expect(screen.getByText('~0.00121 PAXG')).toBeTruthy()
    expect(screen.getByText('0.02%')).toBeTruthy()
    expect(screen.getByText('5%')).toBeTruthy()
    expect(screen.getByText('If it drops 30%')).toBeTruthy()
    expect(color('-$1.50')).toBe(colors.down)
    expect(screen.getByText('Confirm in wallet')).toBeTruthy()
    expect(screen.getByText('Change amount')).toBeTruthy()
    expect(screen.getByLabelText('Data by Coingecko API')).toBeTruthy()
  })

  it('shows only the symbol when the amount is unknown', async () => {
    await renderWithProviders(
      <ConfirmSheet
        quote={{ ...quote, outAmount: null }}
        side="buy"
        date={date}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(screen.getByText('PAXG')).toBeTruthy()
  })

  it('red price impact above 5%', async () => {
    const { unmount } = await renderWithProviders(
      <ConfirmSheet
        quote={{ ...quote, priceImpactPct: 6 }}
        side="buy"
        date={date}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(color('6%')).toBe(colors.down)
    await unmount()
    await renderWithProviders(
      <ConfirmSheet
        quote={{ ...quote, priceImpactPct: 4 }}
        side="buy"
        date={date}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(color('4%')).not.toBe(colors.down)
  })

  it('Confirm in wallet confirms; Change amount goes back to the tiers', async () => {
    await renderWithProviders(<ConfirmSheetHost />)
    let p: Promise<unknown> = Promise.resolve()
    await act(async () => {
      p = requestConfirm({ quote, side: 'buy', date })
    })
    await fireEvent.press(screen.getByText('Change amount'))
    expect(await p).toBe('change')
    await act(async () => {
      p = requestConfirm({ quote, side: 'buy', date })
    })
    await fireEvent.press(screen.getByText('Confirm in wallet'))
    expect(await p).toBe(true)
  })

  it('a sell keeps the plain sheet with Cancel / Confirm', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    await renderWithProviders(
      <ConfirmSheet
        quote={{ ...quote, usd: 12.3 }}
        side="sell"
        percent={50}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    )
    expect(screen.getByText('You sell ~50% of your PAXG')).toBeTruthy()
    expect(screen.getByText('You get ~$12.30 in SOL')).toBeTruthy()
    await fireEvent.press(screen.getByText('Cancel'))
    expect(onCancel).toHaveBeenCalled()
    await fireEvent.press(screen.getByText('Confirm'))
    expect(onConfirm).toHaveBeenCalled()
  })
})

describe('PracticeConfirmSheet (mockup Practice step 3)', () => {
  const practice = { symbol: 'PAXG', imageUrl: null, tier: 'dinner' as const, usd: 50, priceUsd: 4132 }

  it('shows play money, the live price, the downside and the free devnet fee', async () => {
    await renderWithProviders(<PracticeConfirmSheet practice={practice} onConfirm={vi.fn()} onChange={vi.fn()} />)
    expect(screen.getByText('Dinner with PAXG')).toBeTruthy()
    expect(screen.getByText('Flirt')).toBeTruthy()
    expect(screen.getByText('no real money moves')).toBeTruthy()
    expect(screen.getByText('$50.00 play money')).toBeTruthy()
    expect(screen.getByText('~0.0121 PAXG')).toBeTruthy()
    expect(screen.getByText('$4,132 (live)')).toBeTruthy()
    expect(screen.getByText('-$15.00')).toBeTruthy()
    expect(color('Free (devnet)')).toBe(colors.crush)
    expect(screen.getByText('Sign to save the date')).toBeTruthy()
    expect(
      screen.getByText('Your wallet signs a free devnet record, so this pick is timestamped and provable.'),
    ).toBeTruthy()
  })

  it('resolves through the host', async () => {
    await renderWithProviders(<ConfirmSheetHost />)
    let p: Promise<unknown> = Promise.resolve()
    await act(async () => {
      p = requestPracticeConfirm(practice)
    })
    await fireEvent.press(screen.getByText('Sign to save the date'))
    expect(await p).toBe(true)
  })
})
