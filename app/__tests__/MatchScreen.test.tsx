import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { Linking } from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ push: vi.fn(), openShare: vi.fn() }))
vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('expo-router', () => ({ router: { push: m.push } }))
vi.mock('../src/share/shareStore', () => ({ openShare: m.openShare }))
vi.mock('../src/api', () => ({ api: {} }))

import { MatchOverlayHost } from '../src/deck/MatchOverlay'
import { useMatchOverlay, type MatchInfo } from '../src/deck/matchOverlayStore'

const match: MatchInfo = {
  mint: 'Mint1',
  symbol: 'arc',
  imageUrl: null,
  signature: 'SIG',
  network: 'devnet',
  priceUsd: 0.0412,
}

describe('Match screen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    useMatchOverlay.setState({ match })
  })
  afterEach(() => {
    vi.useRealTimers()
    useMatchOverlay.setState({ match: null })
  })

  it('renders the copy with the entry price', async () => {
    await render(<MatchOverlayHost />)
    expect(screen.getByText("It's a Match")).toBeTruthy()
    expect(screen.getByText('You and arc liked each other at $0.0412')).toBeTruthy()
  })

  it('n/a when the price is unknown', async () => {
    useMatchOverlay.setState({ match: { ...match, priceUsd: null } })
    await render(<MatchOverlayHost />)
    expect(screen.getByText('You and arc liked each other at n/a')).toBeTruthy()
  })

  it('never auto-dismisses', async () => {
    vi.useFakeTimers()
    await render(<MatchOverlayHost />)
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    expect(useMatchOverlay.getState().match).not.toBeNull()
    expect(screen.getByText("It's a Match")).toBeTruthy()
  })

  it('Message opens the chat for the matched token', async () => {
    await render(<MatchOverlayHost />)
    await fireEvent.press(screen.getByText('Send arc a message'))
    expect(m.push).toHaveBeenCalledWith('/chat/Mint1')
    expect(useMatchOverlay.getState().match).toBeNull()
  })

  it('Solscan opens the network-aware receipt and keeps the screen up', async () => {
    await render(<MatchOverlayHost />)
    await fireEvent.press(screen.getByText('Solscan receipt'))
    expect(Linking.openURL).toHaveBeenCalledWith('https://solscan.io/tx/SIG?cluster=devnet')
    expect(useMatchOverlay.getState().match).not.toBeNull()
  })

  it('mainnet receipt has no cluster param', async () => {
    useMatchOverlay.setState({ match: { ...match, network: 'mainnet' } })
    await render(<MatchOverlayHost />)
    await fireEvent.press(screen.getByText('Solscan receipt'))
    expect(Linking.openURL).toHaveBeenCalledWith('https://solscan.io/tx/SIG')
  })

  it('Share opens the match share card; Keep swiping dismisses', async () => {
    await render(<MatchOverlayHost />)
    await fireEvent.press(screen.getByText('Share'))
    expect(m.openShare).toHaveBeenCalledWith(expect.objectContaining({ variant: 'match' }))
    expect(useMatchOverlay.getState().match).not.toBeNull()
    await fireEvent.press(screen.getByText('Keep swiping'))
    expect(useMatchOverlay.getState().match).toBeNull()
  })

  it('renders nothing without a match', async () => {
    useMatchOverlay.setState({ match: null })
    await render(<MatchOverlayHost />)
    expect(screen.queryByText("It's a Match")).toBeNull()
  })

  it('while the match is still syncing, Message is disabled and says so', async () => {
    useMatchOverlay.setState({ match: { ...match, syncing: true } })
    await render(<MatchOverlayHost />)
    expect(screen.getByText('Syncing your match…')).toBeTruthy()
    const btn = screen.getByLabelText('Send arc a message')
    expect(btn.props.accessibilityState).toMatchObject({ disabled: true })
    await fireEvent.press(btn)
    expect(m.push).not.toHaveBeenCalled()
    expect(useMatchOverlay.getState().match).not.toBeNull()
    // Solscan stays usable.
    await fireEvent.press(screen.getByText('Solscan receipt'))
    expect(Linking.openURL).toHaveBeenCalled()
  })

  it('a recorded match has Message enabled and no syncing note', async () => {
    await render(<MatchOverlayHost />)
    expect(screen.queryByText('Syncing your match…')).toBeNull()
    expect(screen.getByLabelText('Send arc a message').props.accessibilityState).toMatchObject({ disabled: false })
  })
})
