import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { Alert } from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  Err: class FakeApiError extends Error {
    constructor(
      public status: number,
      public code: string,
    ) {
      super(`${status} ${code}`)
    }
  },
  api: { chat: vi.fn(), token: vi.fn(), matches: vi.fn() },
  back: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  navigate: vi.fn(),
  params: { mint: 'MINT1' } as Record<string, string>,
}))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: m.Err }))
vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('expo-router', () => ({
  router: { back: m.back, replace: m.replace, push: m.push, navigate: m.navigate, canGoBack: () => true },
  useLocalSearchParams: () => m.params,
}))

import Chat from '../app/chat/[mint]'
import { cacheCard } from '../src/deck/cardCache'
import { chattedStore, resetChatted } from '../src/matches/chattedStore'
import { resetMatches, useMatches, type MatchEntry } from '../src/matches/matchesStore'
import { useStore } from '../src/state/store'

const card = {
  mint: 'MINT1',
  poolAddress: 'P',
  deck: 'fresh',
  symbol: 'WIF',
  name: 'dogwifhat',
  imageUrl: null,
  priceUsd: 1,
  change24hPct: 1,
  liquidityUsd: 1,
  holders: 1,
  top10Pct: 1,
  poolCreatedAt: null,
  gtScore: null,
  flags: [],
  rwa: null,
} as never

const entry: MatchEntry = {
  mint: 'MINT1',
  symbol: 'WIF',
  imageUrl: null,
  network: 'devnet',
  deck: 'fresh',
  kind: 'like',
  signature: 'SIG',
  swipedAt: '2026-12-06T12:00:00Z',
  entryPriceUsd: 0.5,
  currentPriceUsd: 1,
  changePct: 100,
  usdAmount: null,
  isSuper: false,
}

async function* stream(...chunks: string[]) {
  for (const c of chunks) yield c
}

afterEach(async () => {
  await cleanup()
})

describe('chat screen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = { mint: 'MINT1' }
    cacheCard(card)
    resetChatted()
    useStore.setState({ ...useStore.getInitialState(), network: 'devnet', jwt: 'j', wallet: 'W' }, true)
    m.api.matches.mockResolvedValue({ matches: [] })
    // Chat is only for matches.
    useMatches.setState({ byMint: { MINT1: entry }, network: 'devnet' })
  })

  it('appends streamed chunks into one assistant bubble in order', async () => {
    m.api.chat.mockImplementation(() => stream('Hel', 'lo ', 'there'))
    await renderWithProviders(<Chat />)
    await fireEvent.changeText(screen.getByTestId('chat-input'), 'hi')
    await fireEvent.press(screen.getByLabelText('Send'))
    await waitFor(() => expect(screen.getByText('Hello there')).toBeTruthy())
    expect(screen.getAllByLabelText('Data by Coingecko API').length).toBe(1)
  })

  it('tapping a suggested chip sends that text', async () => {
    m.api.chat.mockImplementation(() => stream('ok'))
    await renderWithProviders(<Chat />)
    await fireEvent.press(screen.getByText('Any red flags?'))
    await waitFor(() => expect(m.api.chat).toHaveBeenCalledWith('MINT1', [{ role: 'user', content: 'Any red flags?' }]))
    await waitFor(() => expect(screen.queryByText('Why are you pumping?')).toBeNull())
  })

  it('a 429 shows the limit message and disables input', async () => {
    m.api.chat.mockImplementation(async function* () {
      throw new m.Err(429, 'chat_limit')
    })
    await renderWithProviders(<Chat />)
    await fireEvent.press(screen.getByText('Who holds you?'))
    await waitFor(() => expect(screen.getByText("You've chatted enough for today, come back tomorrow")).toBeTruthy())
    expect(screen.getByTestId('chat-input').props.editable).toBe(false)
  })

  it('chat_unavailable shows the tongue-tied message with a retry that re-sends', async () => {
    m.api.chat.mockImplementationOnce(async function* () {
      throw new m.Err(502, 'chat_unavailable')
    })
    await renderWithProviders(<Chat />)
    await fireEvent.press(screen.getByText('Who holds you?'))
    await waitFor(() => expect(screen.getByText("I'm tongue-tied right now, try again in a bit")).toBeTruthy())
    m.api.chat.mockImplementation(() => stream('back'))
    await fireEvent.press(screen.getByText('Retry'))
    await waitFor(() => expect(screen.getByText('back')).toBeTruthy())
    expect(m.api.chat).toHaveBeenCalledTimes(2)
  })

  it('sends at most the last 10 messages', async () => {
    m.api.chat.mockImplementation(() => stream('r'))
    await renderWithProviders(<Chat />)
    for (let i = 0; i < 7; i++) {
      await fireEvent.changeText(screen.getByTestId('chat-input'), `q${i}`)
      await fireEvent.press(screen.getByLabelText('Send'))
      await waitFor(() => expect(m.api.chat).toHaveBeenCalledTimes(i + 1))
      await waitFor(() => expect(screen.getByTestId('chat-input').props.editable).toBe(true))
    }
    const last = m.api.chat.mock.calls[6][1]
    expect(last.length).toBe(10)
    expect(last[9]).toEqual({ role: 'user', content: 'q6' })
  })

  it('mid-stream error drops the partial bubble; Retry re-sends and streams a fresh reply', async () => {
    m.api.chat.mockImplementationOnce(async function* () {
      yield 'part'
      throw new m.Err(200, 'chat_unavailable')
    })
    await renderWithProviders(<Chat />)
    await fireEvent.press(screen.getByText('Who holds you?'))
    await waitFor(() => expect(screen.getByText("I'm tongue-tied right now, try again in a bit")).toBeTruthy())
    expect(screen.queryByText('part')).toBeNull()
    m.api.chat.mockImplementation(() => stream('fresh'))
    await fireEvent.press(screen.getByText('Retry'))
    await waitFor(() => expect(screen.getByText('fresh')).toBeTruthy())
    expect(m.api.chat).toHaveBeenCalledTimes(2)
    expect(m.api.chat.mock.calls[1][1]).toEqual([{ role: 'user', content: 'Who holds you?' }])
  })

  it('Stop keeps the partial text and re-enables input without an error notice', async () => {
    let release: () => void = () => {}
    m.api.chat.mockImplementation(async function* () {
      yield 'partial'
      await new Promise<void>((r) => (release = r))
      yield 'never'
    })
    await renderWithProviders(<Chat />)
    await fireEvent.press(screen.getByText('Who holds you?'))
    await waitFor(() => expect(screen.getByText('partial')).toBeTruthy())
    expect(screen.getByTestId('chat-input').props.editable).toBe(false)
    await fireEvent.press(screen.getByLabelText('Stop'))
    await waitFor(() => expect(screen.getByTestId('chat-input').props.editable).toBe(true))
    expect(screen.getByText('partial')).toBeTruthy()
    expect(screen.queryByText("I'm tongue-tied right now, try again in a bit")).toBeNull()
    release()
  })

  it('shows a typing indicator, no attribution, until text arrives', async () => {
    let release: () => void = () => {}
    m.api.chat.mockImplementation(async function* () {
      await new Promise<void>((r) => (release = r))
      yield 'hi'
    })
    await renderWithProviders(<Chat />)
    await fireEvent.press(screen.getByText('Who holds you?'))
    await waitFor(() => expect(screen.getByTestId('typing')).toBeTruthy())
    expect(screen.queryByLabelText('Data by Coingecko API')).toBeNull()
    release()
    await waitFor(() => expect(screen.getByText('hi')).toBeTruthy())
  })

  it('two chip taps in the same frame start only one stream', async () => {
    m.api.chat.mockImplementation(() => stream('ok'))
    await renderWithProviders(<Chat />)
    const chip = screen.getByText('Who holds you?')
    // Both presses land in the same act() batch (same frame), and the act is awaited so nothing leaks.
    await act(async () => {
      fireEvent.press(chip)
      fireEvent.press(chip)
    })
    await waitFor(() => expect(screen.getByText('ok')).toBeTruthy())
    expect(m.api.chat).toHaveBeenCalledTimes(1)
  })

  describe('opened from the other mode (cross-mode push link)', () => {
    it('a Real match opened in Practice shows no composer, a banner, and Switch to Real (acknowledged first)', async () => {
      m.params = { mint: 'MINT1', network: 'mainnet' }
      m.api.matches.mockImplementation(async (n: string) => ({
        matches:
          n === 'mainnet'
            ? [
                {
                  mint: 'MINT1',
                  symbol: 'WIF',
                  imageUrl: null,
                  network: 'mainnet' as const,
                  deck: 'fresh' as const,
                  kind: 'like' as const,
                  signature: 'SIGM',
                  swipedAt: '2026-12-06T12:00:00Z',
                  entryPriceUsd: 1,
                  currentPriceUsd: 0.5,
                  changePct: -50,
                  usdAmount: 5,
                },
              ]
            : [],
      }))
      const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {})
      await renderWithProviders(<Chat />)
      await waitFor(() => expect(screen.getByText('This match is in Real mode')).toBeTruthy())
      expect(screen.queryByTestId('chat-input')).toBeNull()
      expect(screen.queryByText('Any red flags?')).toBeNull()
      // The match itself is shown (date + receipt), read-only.
      expect(screen.getByText('You matched on Dec 6')).toBeTruthy()
      await fireEvent.press(screen.getByLabelText('Switch to Real'))
      const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]
      await act(async () => buttons.find((b) => b.text === 'Use real SOL')?.onPress?.())
      await waitFor(() => expect(screen.getByTestId('chat-input')).toBeTruthy())
      expect(useStore.getState().network).toBe('mainnet')
      expect(m.api.chat).not.toHaveBeenCalled()
      alert.mockRestore()
    })

    it('a Practice match opened in Real shows no composer until Switch to Practice', async () => {
      useStore.setState({ network: 'mainnet' })
      useMatches.setState({ byMint: {}, network: 'mainnet' })
      m.params = { mint: 'MINT1', network: 'devnet' }
      m.api.matches.mockImplementation(async (n: string) => ({ matches: n === 'devnet' ? [entry] : [] }))
      await renderWithProviders(<Chat />)
      await waitFor(() => expect(screen.getByText('This match is in Practice mode')).toBeTruthy())
      expect(screen.queryByTestId('chat-input')).toBeNull()
      await fireEvent.press(screen.getByLabelText('Switch to Practice'))
      await waitFor(() => expect(screen.getByTestId('chat-input')).toBeTruthy())
      expect(useStore.getState().network).toBe('devnet')
    })
  })

  describe('matched-only gating', () => {
    it('header shows status + % since match, the match date and Solscan', async () => {
      await renderWithProviders(<Chat />)
      await waitFor(() => expect(screen.getByText('Still dating')).toBeTruthy())
      expect(screen.getByText('100%')).toBeTruthy()
      expect(screen.getByText('You matched on Dec 6')).toBeTruthy()
      expect(screen.getByLabelText('Solscan')).toBeTruthy()
    })

    it('an unmatched mint shows Match first instead of the composer', async () => {
      useMatches.setState({ byMint: {}, network: 'devnet' })
      await renderWithProviders(<Chat />)
      await waitFor(() => expect(screen.getByText('Match first')).toBeTruthy())
      expect(screen.queryByTestId('chat-input')).toBeNull()
      expect(screen.queryByText('Who holds you?')).toBeNull()
      await fireEvent.press(screen.getByLabelText('Back to profile'))
      expect(m.replace).toHaveBeenCalledWith('/token/MINT1?network=devnet')
    })

    it('the info button opens the profile with navigate, or goes back when the profile is the previous screen', async () => {
      await renderWithProviders(<Chat />)
      await waitFor(() => expect(screen.getByTestId('chat-input')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Open WIF profile'))
      expect(m.navigate).toHaveBeenCalledWith('/token/MINT1?network=devnet&from=chat')
      expect(m.push).not.toHaveBeenCalled()
      await cleanup()
      m.params = { mint: 'MINT1', network: 'devnet', from: 'profile' }
      await renderWithProviders(<Chat />)
      await waitFor(() => expect(screen.getByTestId('chat-input')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Open WIF profile'))
      expect(m.back).toHaveBeenCalledTimes(1)
      expect(m.navigate).toHaveBeenCalledTimes(1)
    })

    it('loads matches first when the store is empty, then gates', async () => {
      resetMatches()
      await renderWithProviders(<Chat />)
      await waitFor(() => expect(screen.getByText('Match first')).toBeTruthy())
      expect(m.api.matches).toHaveBeenCalledWith('devnet')
      expect(m.api.chat).not.toHaveBeenCalled()
    })

    it('a 403 not_matched from the Worker shows the Match first state', async () => {
      m.api.chat.mockImplementation(async function* () {
        throw new m.Err(403, 'not_matched')
      })
      await renderWithProviders(<Chat />)
      await fireEvent.press(screen.getByText('Who holds you?'))
      await waitFor(() => expect(screen.getByText('Match first')).toBeTruthy())
      expect(screen.queryByTestId('chat-input')).toBeNull()
      expect(screen.queryByText("I'm tongue-tied right now, try again in a bit")).toBeNull()
      expect(chattedStore.has('MINT1')).toBe(false)
    })

    it('a failed request (no chunk) does not mark the mint as chatted', async () => {
      m.api.chat.mockImplementation(async function* () {
        throw new m.Err(502, 'chat_unavailable')
      })
      await renderWithProviders(<Chat />)
      await fireEvent.press(screen.getByText('Who holds you?'))
      await waitFor(() => expect(screen.getByText("I'm tongue-tied right now, try again in a bit")).toBeTruthy())
      expect(chattedStore.has('MINT1')).toBe(false)
    })

    it('the first streamed chunk marks the mint as chatted', async () => {
      m.api.chat.mockImplementation(() => stream('ok'))
      await renderWithProviders(<Chat />)
      expect(chattedStore.has('MINT1')).toBe(false)
      await fireEvent.press(screen.getByText('Who holds you?'))
      await waitFor(() => expect(chattedStore.has('MINT1')).toBe(true))
    })
  })
})
