import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { confirm, useDialog } from '../src/components/Dialog'
import { REAL_MODE_DIALOG, requestNetwork } from '../src/components/NetworkToggle'
import { useStore } from '../src/state/store'
import { renderWithProviders } from '../test/test-utils'
import { StyleSheet, Text } from 'react-native'
import { palettes } from '../src/theme'

// Hoisted above the imports by vitest.
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

const opts = {
  title: 'Leave the date?',
  message: 'You can come back any time.',
  confirmLabel: 'Leave',
  cancelLabel: 'Stay',
  tone: 'danger' as const,
  icon: 'heart-break' as const,
}

afterEach(async () => {
  await cleanup()
})

beforeEach(() => {
  useStore.setState({ network: 'devnet' })
})

async function open(o = opts) {
  await renderWithProviders(<Text>screen</Text>)
  let result: Promise<boolean> = Promise.resolve(false)
  await act(async () => {
    result = confirm(o)
  })
  // Wrapped so `await open()` does not wait for the dialog's answer.
  return { result }
}

describe('confirm dialog', () => {
  it('renders title, message and both buttons in the Moonmatch card', async () => {
    await open()
    expect(screen.getByText('Leave the date?')).toBeTruthy()
    expect(screen.getByText('You can come back any time.')).toBeTruthy()
    expect(screen.getByLabelText('Leave')).toBeTruthy()
    expect(screen.getByLabelText('Stay')).toBeTruthy()
  })

  it('resolves true on confirm and closes', async () => {
    const { result } = await open()
    await fireEvent.press(screen.getByTestId('dialog-confirm'))
    await expect(result).resolves.toBe(true)
    expect(screen.queryByText('Leave the date?')).toBeNull()
  })

  it('resolves false on cancel', async () => {
    const { result } = await open()
    await fireEvent.press(screen.getByLabelText('Stay'))
    await expect(result).resolves.toBe(false)
    expect(screen.queryByText('Leave the date?')).toBeNull()
  })

  it('the Android back button cancels', async () => {
    const { result } = await open()
    await fireEvent(screen.getByTestId('dialog'), 'requestClose')
    await expect(result).resolves.toBe(false)
    expect(useDialog.getState().current).toBeNull()
  })

  it('darkens the page behind it with the strong scrim and sits on the sheet colour', async () => {
    await open()
    const fill = StyleSheet.flatten(
      screen.getByTestId('dialog-scrim-fill', { includeHiddenElements: true }).props.style,
    )
    // The test phone is light: never the old near-white ink wash.
    expect(fill.backgroundColor).toBe(palettes.light.scrimStrong)
    expect(fill.opacity).toBeUndefined()
    expect(StyleSheet.flatten(screen.getByTestId('dialog').props.style).backgroundColor).toBe(palettes.light.sheet)
  })

  it('tapping the scrim cancels', async () => {
    const { result } = await open()
    await fireEvent.press(screen.getByTestId('dialog-scrim', { includeHiddenElements: true }))
    await expect(result).resolves.toBe(false)
  })

  it('a newer request replaces an open one, which resolves false', async () => {
    const { result: first } = await open()
    let second: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      second = confirm({ ...opts, title: 'Second?' })
    })
    await expect(first).resolves.toBe(false)
    expect(screen.getByText('Second?')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('dialog-confirm'))
    await expect(second).resolves.toBe(true)
  })

  it('uses a custom confirm testID when given', async () => {
    await open({ ...opts, confirmTestID: 'confirm-break-up' } as typeof opts)
    expect(screen.getByTestId('confirm-break-up')).toBeTruthy()
  })
})

describe('Real mode warning', () => {
  it('uses the agreed copy, no dashes', () => {
    expect(REAL_MODE_DIALOG).toEqual({
      title: 'Switch to Commit?',
      message:
        'Commit uses your real SOL. Every right swipe buys the token with SOL from your wallet. You confirm each buy before it happens.',
      confirmLabel: 'Use real SOL',
      cancelLabel: 'Cancel',
      tone: 'default',
      icon: 'wallet',
    })
  })

  it('switches only after Use real SOL; Cancel and back keep Practice', async () => {
    await renderWithProviders(<Text>screen</Text>)
    let pending: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      pending = requestNetwork('mainnet')
    })
    expect(screen.getByText('Switch to Commit?')).toBeTruthy()
    await fireEvent(screen.getByTestId('dialog'), 'requestClose')
    await expect(pending).resolves.toBe(false)
    expect(useStore.getState().network).toBe('devnet')

    await act(async () => {
      pending = requestNetwork('mainnet')
    })
    await fireEvent.press(screen.getByLabelText('Use real SOL'))
    await expect(pending).resolves.toBe(true)
    await waitFor(() => expect(useStore.getState().network).toBe('mainnet'))

    // Back to Practice never asks.
    await act(async () => {
      pending = requestNetwork('devnet')
    })
    await expect(pending).resolves.toBe(true)
    expect(screen.queryByText('Switch to Commit?')).toBeNull()
  })
})
