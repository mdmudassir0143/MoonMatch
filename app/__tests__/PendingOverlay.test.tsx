import { act, render, screen } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

import { PendingOverlay } from '../src/deck/PendingOverlay'
import { useSwipeProgress } from '../src/deck/swipeProgress'
import { useStore } from '../src/state/store'

describe('PendingOverlay', () => {
  beforeEach(() => {
    useSwipeProgress.getState().clear()
    useStore.setState({ network: 'devnet' })
  })

  it('shows nothing unless this card is the tracked swipe', async () => {
    useSwipeProgress.getState().start('OTHER')
    await render(<PendingOverlay mint="M" symbol="arc" />)
    expect(screen.queryByText("Sliding into arc's DMs…")).toBeNull()
  })

  it('shows the Practice checklist with live state and disappears when cleared', async () => {
    useSwipeProgress.getState().start('M')
    await render(<PendingOverlay mint="M" symbol="arc" />)
    expect(screen.getByText("Sliding into arc's DMs…")).toBeTruthy()
    expect(screen.getByLabelText('Checking…: checking')).toBeTruthy()
    expect(screen.queryByText('Practice SOL topped up')).toBeNull()
    await act(async () => useSwipeProgress.getState().set('awaiting_signature'))
    expect(screen.getByLabelText('Confirm in your wallet: in progress')).toBeTruthy()
    expect(screen.getByLabelText('Practice SOL topped up: not needed')).toBeTruthy()
    await act(async () => useSwipeProgress.getState().clear())
    expect(screen.queryByText("Sliding into arc's DMs…")).toBeNull()
  })

  it('Real starts with Quote ready', async () => {
    useStore.setState({ network: 'mainnet' })
    useSwipeProgress.getState().start('M')
    useSwipeProgress.getState().set('quote')
    await render(<PendingOverlay mint="M" symbol="arc" />)
    expect(screen.getByLabelText('Quote ready: in progress')).toBeTruthy()
    expect(screen.getByLabelText('Making it official on-chain: to do')).toBeTruthy()
  })
})
