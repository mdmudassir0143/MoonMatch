import type { TokenCard } from '@moonmatch/shared'
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({
  api: {
    token: vi.fn(),
    chart: vi.fn(),
    holders: vi.fn(),
    trades: vi.fn(),
    smartMoney: vi.fn(),
    matches: vi.fn(),
    unmatch: vi.fn(),
    bankroll: vi.fn(),
    addPracticeDate: vi.fn(),
  },
  anotherDate: vi.fn(),
  date: vi.fn(),
  router: { back: vi.fn(), push: vi.fn(), replace: vi.fn(), navigate: vi.fn() },
  params: { mint: 'MINT1' } as Record<string, string>,
  onSwipe: vi.fn(),
  sell: vi.fn(),
  toast: vi.fn(),
}))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('../src/api', () => ({ api: m.api, ApiError: class extends Error {} }))
vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('expo-router', () => ({ router: m.router, useLocalSearchParams: () => m.params }))
vi.mock('../src/deck/useSwipeActions', () => ({ useSwipeActions: () => ({ onSwipe: m.onSwipe }) }))
vi.mock('../src/swap/useSwap', () => ({ useSwap: () => ({ buy: vi.fn(), sell: m.sell, anotherDate: m.anotherDate }) }))
vi.mock('../src/dates/dateSheetStore', () => ({ requestDate: m.date }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))

import Profile from '../app/token/[mint]'
import { cacheCard, useDismissed } from '../src/deck/cardCache'
import { resetMatches, useMatches, type MatchEntry } from '../src/matches/matchesStore'
import { useStore } from '../src/state/store'
import { resetBankroll } from '../src/dates/bankrollStore'

const card: TokenCard = {
  mint: 'MINT1',
  poolAddress: 'POOL',
  deck: 'fresh',
  symbol: 'WIF',
  name: 'dogwifhat',
  imageUrl: null,
  priceUsd: 1.5,
  change24hPct: 12.4,
  liquidityUsd: 1e6,
  holders: 100,
  top10Pct: 65,
  poolCreatedAt: null,
  gtScore: null,
  mintAuthority: null,
  freezeAuthority: null,
  honeypot: null,
  volume24hUsd: null,
  buys24h: null,
  sells24h: null,
  buyers24h: null,
  sellers24h: null,
  flags: [{ id: 'top10_concentration', tone: 'red', label: 'Top 10 own 65%' }],
  rwa: null,
}

const entry = (o: Partial<MatchEntry> = {}): MatchEntry => ({
  mint: 'MINT1',
  symbol: 'WIF',
  imageUrl: null,
  network: 'devnet',
  deck: 'fresh',
  kind: 'like',
  signature: 'SIG',
  swipedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  entryPriceUsd: 1,
  currentPriceUsd: 1.5,
  changePct: 50,
  usdAmount: null,
  isSuper: false,
  ...o,
})

const swipeLabels = ['Pass', 'Crush', 'Like']

async function render() {
  await renderWithProviders(<Profile />)
}

afterEach(async () => {
  await cleanup()
})

describe('token profile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.params = { mint: 'MINT1' }
    resetMatches()
    useDismissed.setState({ mints: [] })
    useStore.setState({ ...useStore.getInitialState(), network: 'devnet', jwt: 'j', wallet: 'W' }, true)
    cacheCard(card)
    m.api.token.mockResolvedValue(card)
    m.api.chart.mockResolvedValue({ points: [] })
    m.api.holders.mockResolvedValue({ holders: [{ address: '7xKXabcdefghij9fQa', pct: 18.2, label: null }] })
    m.api.trades.mockResolvedValue({ trades: [] })
    m.api.smartMoney.mockResolvedValue({ verdict: 'in', label: 'Smart money still in', provenIn: 3, provenTotal: 3 })
    m.api.matches.mockResolvedValue({ matches: [] })
    m.api.bankroll.mockResolvedValue({ cashUsd: 900, open: [] })
    resetBankroll()
  })

  describe('not matched', () => {
    it('shows Pass / Crush / Like only, with no Message and no Break up', async () => {
      await render()
      await waitFor(() => expect(screen.getByLabelText('Like')).toBeTruthy())
      for (const l of swipeLabels) expect(screen.getByLabelText(l)).toBeTruthy()
      expect(screen.queryByLabelText('Message WIF')).toBeNull()
      expect(screen.queryByLabelText('Break up')).toBeNull()
      expect(screen.queryByTestId('since-card')).toBeNull()
    })

    it('renders the data prompts and admirers', async () => {
      await render()
      await waitFor(() => expect(screen.getByText('A keeper: Smart money still in')).toBeTruthy())
      expect(screen.getByText('My red flags')).toBeTruthy()
      expect(screen.getByText('Top 10 own 65%')).toBeTruthy()
      expect(screen.getByText('My top admirers')).toBeTruthy()
      expect(screen.getByText('Recent dates')).toBeTruthy()
      expect(screen.getByText('$1.50')).toBeTruthy()
    })

    it('Last 24h: buys in up, sells in down, a proportional bar and a muted detail line', async () => {
      const busy = { ...card, buys24h: 1400, sells24h: 600, buyers24h: 900, sellers24h: 310, volume24hUsd: 6_500 }
      cacheCard(busy)
      m.api.token.mockResolvedValue(busy)
      await render()
      await waitFor(() => expect(screen.getByText('Last 24h')).toBeTruthy())
      const colors = (await import('../src/theme')).palettes.light
      const { StyleSheet } = await import('react-native')
      const color = (t: string) => StyleSheet.flatten(screen.getByText(t).props.style).color
      expect(screen.getByText('1,400 buys')).toBeTruthy()
      expect(color('1,400 buys')).toBe(colors.up)
      expect(color('600 sells')).toBe(colors.down)
      expect(StyleSheet.flatten(screen.getByTestId('trades-bar-buys').props.style).flex).toBeCloseTo(0.7)
      expect(StyleSheet.flatten(screen.getByTestId('trades-bar-sells').props.style).flex).toBeCloseTo(0.3)
      expect(screen.getByText('900 buyers · 310 sellers · $6.5K volume')).toBeTruthy()
    })

    it('Last 24h is hidden when buys and sells are both unknown', async () => {
      await render()
      await waitFor(() => expect(screen.getByText('My top admirers')).toBeTruthy())
      expect(screen.queryByText('Last 24h')).toBeNull()
    })

    it('Last 24h with one side unknown shows n/a and no bar split', async () => {
      const half = { ...card, buys24h: 5 }
      cacheCard(half)
      m.api.token.mockResolvedValue(half)
      await render()
      await waitFor(() => expect(screen.getByText('Last 24h')).toBeTruthy())
      expect(screen.getByText('5 buys')).toBeTruthy()
      expect(screen.getByText('n/a sells')).toBeTruthy()
      expect(screen.queryByTestId('trades-bar-buys')).toBeNull()
      expect(screen.getByText('n/a buyers · n/a sellers · n/a volume')).toBeTruthy()
    })

    it('Like goes through useSwipeActions and leaves the profile on advance', async () => {
      m.onSwipe.mockResolvedValue('advance')
      await render()
      await waitFor(() => expect(screen.getByLabelText('Like')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Like'))
      await waitFor(() => expect(m.router.back).toHaveBeenCalled())
      expect(m.onSwipe).toHaveBeenCalledWith(expect.objectContaining({ mint: 'MINT1' }), 'right')
      expect(useDismissed.getState().mints).toEqual(['MINT1'])
    })

    it('Crush swipes up; a returned card stays on the profile', async () => {
      m.onSwipe.mockResolvedValue('return')
      await render()
      await waitFor(() => expect(screen.getByLabelText('Crush')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Crush'))
      await waitFor(() => expect(m.onSwipe).toHaveBeenCalledWith(expect.anything(), 'up'))
      expect(m.router.back).not.toHaveBeenCalled()
    })

    it('when /matches cannot be loaded it shows no swipe buttons, only a retry', async () => {
      m.api.matches.mockRejectedValue(new Error('down'))
      await render()
      await waitFor(() => expect(screen.getByLabelText('Retry your matches')).toBeTruthy())
      for (const l of swipeLabels) expect(screen.queryByLabelText(l)).toBeNull()
    })
  })

  describe('matched', () => {
    beforeEach(() => {
      useMatches.setState({ byMint: { MINT1: entry() }, network: 'devnet' })
    })

    it('shows Message + Break up and never Pass / Crush / Like', async () => {
      await render()
      await waitFor(() => expect(screen.getByLabelText('Message WIF')).toBeTruthy())
      expect(screen.getByLabelText('Break up')).toBeTruthy()
      for (const l of swipeLabels) expect(screen.queryByLabelText(l)).toBeNull()
    })

    it('shows the relationship status and % since the match', async () => {
      await render()
      await waitFor(() => expect(screen.getByText('Still dating')).toBeTruthy())
      expect(screen.getByText('Since you matched')).toBeTruthy()
      expect(screen.getByText('50.0%')).toBeTruthy()
      expect(screen.getByText('Matched 2d ago · Flirt')).toBeTruthy()
    })

    it('an unknown entry price shows n/a', async () => {
      useMatches.setState({ byMint: { MINT1: entry({ entryPriceUsd: null }) }, network: 'devnet' })
      await render()
      await waitFor(() => expect(screen.getByTestId('since-card')).toBeTruthy())
      expect(screen.getAllByText('n/a').length).toBeGreaterThanOrEqual(1)
    })

    it('draws the match marker only when the match is inside the chart window', async () => {
      const t = Date.parse(entry().swipedAt) / 1000
      m.api.chart.mockResolvedValue({
        points: [
          { t: t - 100, c: 1 },
          { t: t + 100, c: 2 },
        ],
      })
      await render()
      await waitFor(() => expect(screen.getByTestId('match-marker')).toBeTruthy())
    })

    it('Message opens the chat (navigate, carrying the mode)', async () => {
      await render()
      await waitFor(() => expect(screen.getByLabelText('Message WIF')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Message WIF'))
      expect(m.router.navigate).toHaveBeenCalledWith('/chat/MINT1?network=devnet&from=profile')
      expect(m.router.push).not.toHaveBeenCalled()
    })

    it('Message goes back when the chat is the previous screen (no chat/profile pile-up)', async () => {
      m.params = { mint: 'MINT1', network: 'devnet', from: 'chat' }
      await render()
      await waitFor(() => expect(screen.getByLabelText('Message WIF')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Message WIF'))
      expect(m.router.back).toHaveBeenCalledTimes(1)
      expect(m.router.navigate).not.toHaveBeenCalled()
    })

    it('Practice Break up: confirm → unmatch → removed from store → toast → back', async () => {
      m.api.unmatch.mockResolvedValue({ ok: true })
      await render()
      await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Break up'))
      expect(screen.getByText('Break up with WIF?')).toBeTruthy()
      expect(screen.getByText("It'll disappear from your matches. Your on-chain like stays as history.")).toBeTruthy()
      expect(m.api.unmatch).not.toHaveBeenCalled()
      await fireEvent.press(screen.getByTestId('confirm-break-up'))
      await waitFor(() => expect(m.router.back).toHaveBeenCalled())
      expect(m.api.unmatch).toHaveBeenCalledWith('MINT1', 'devnet')
      expect(useMatches.getState().isMatched('MINT1')).toBe(false)
      expect(m.toast).toHaveBeenCalledWith('You broke up with WIF', 'success')
      expect(m.sell).not.toHaveBeenCalled()
    })

    it('Practice Break up failure keeps the match and toasts', async () => {
      m.api.unmatch.mockRejectedValue(new Error('500'))
      await render()
      await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Break up'))
      await fireEvent.press(screen.getByTestId('confirm-break-up'))
      await waitFor(() => expect(m.toast).toHaveBeenCalledWith("Couldn't break up right now, try again", 'error'))
      expect(useMatches.getState().isMatched('MINT1')).toBe(true)
      expect(m.router.back).not.toHaveBeenCalled()
    })

    describe('dates', () => {
      const open = {
        mint: 'MINT1',
        symbol: 'WIF',
        imageUrl: null,
        tier: 'dinner' as const,
        investedUsd: 50,
        qty: 25,
        entryPriceUsd: 2,
        currentPriceUsd: 2.084,
        valueUsd: 52.1,
        pnlUsd: 2.1,
        pnlPct: 4.2,
        openedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      }

      it('Practice: Paper position from the bankroll with value, P&L, holding, entry and the tier line', async () => {
        useMatches.setState({
          byMint: { MINT1: entry({ tier: 'dinner', qty: 25, investedUsd: 50, usdAmount: 50, entryPriceUsd: 2 }) },
          network: 'devnet',
        })
        m.api.bankroll.mockResolvedValue({ cashUsd: 900, open: [open] })
        await render()
        await waitFor(() => expect(screen.getByText('$52.10')).toBeTruthy())
        expect(screen.getByText('Flirt position')).toBeTruthy()
        expect(screen.getByTestId('flirt-badge').props.children).toBe('Flirt')
        expect(screen.getByText('invested $50.00')).toBeTruthy()
        expect(screen.getByText('+$2.10')).toBeTruthy()
        expect(screen.getByText('+4.2%')).toBeTruthy()
        expect(screen.getByText('25 WIF')).toBeTruthy()
        expect(screen.getByText('$2.00')).toBeTruthy()
        expect(screen.getByText('Flirt dinner · 2 days ago')).toBeTruthy()
        expect(screen.getByLabelText('Another date')).toBeTruthy()
      })

      it('a match with no position shows No date yet and Another date', async () => {
        await render()
        await waitFor(() => expect(screen.getByText('No date yet')).toBeTruthy())
        expect(screen.getByLabelText('Another date')).toBeTruthy()
        expect(screen.getByTestId('prompt-red')).toBeTruthy()
      })

      it('Practice Another date: tier sheet, then POST add with a request id, then refresh', async () => {
        m.date.mockResolvedValue({ tier: 'coffee', usd: 10 })
        m.api.addPracticeDate.mockResolvedValue({ ok: true, match: {}, position: null, cashUsd: 890, replayed: false })
        await render()
        await waitFor(() => expect(screen.getByLabelText('Another date')).toBeTruthy())
        m.api.matches.mockClear()
        await fireEvent.press(screen.getByLabelText('Another date'))
        await waitFor(() => expect(m.toast).toHaveBeenCalledWith('Another date with WIF', 'success'))
        expect(m.date).toHaveBeenCalledWith(expect.objectContaining({ network: 'devnet', mint: 'MINT1' }))
        const [mint, body] = m.api.addPracticeDate.mock.calls[0]
        expect(mint).toBe('MINT1')
        expect(body).toMatchObject({ usdAmount: 10, tier: 'coffee' })
        expect(body.requestId).toMatch(/^[0-9a-f]{32}$/)
        expect(m.api.matches).toHaveBeenCalledWith('devnet')
      })

      it('Practice Another date passed on the tier sheet sends nothing', async () => {
        m.date.mockResolvedValue(null)
        await render()
        await waitFor(() => expect(screen.getByLabelText('Another date')).toBeTruthy())
        await fireEvent.press(screen.getByLabelText('Another date'))
        await waitFor(() => expect(m.date).toHaveBeenCalled())
        expect(m.api.addPracticeDate).not.toHaveBeenCalled()
      })

      it('Practice Break up shows the credited amount', async () => {
        m.api.unmatch.mockResolvedValue({ ok: true, creditedUsd: 52.1, cashUsd: 952.1 })
        await render()
        await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
        await fireEvent.press(screen.getByLabelText('Break up'))
        await fireEvent.press(screen.getByTestId('confirm-break-up'))
        await waitFor(() =>
          expect(m.toast).toHaveBeenCalledWith('You broke up with WIF. $52.10 back in your date fund', 'success'),
        )
      })

      it('Real: position from every buy, Another date goes through the swap flow', async () => {
        useStore.setState({ network: 'mainnet' })
        useMatches.setState({
          byMint: {
            MINT1: entry({ network: 'mainnet', tier: 'dinner', investedUsd: 5, qty: 5, entryPriceUsd: 1 }),
          },
          network: 'mainnet',
        })
        m.anotherDate.mockResolvedValue(true)
        await render()
        await waitFor(() => expect(screen.getByText('Your position')).toBeTruthy())
        expect(screen.getByText('$7.50')).toBeTruthy()
        expect(screen.getByText('+$2.50')).toBeTruthy()
        expect(screen.getByText('+50.0%')).toBeTruthy()
        expect(screen.getByText('Dinner date · 2 days ago')).toBeTruthy()
        expect(screen.queryByTestId('flirt-badge')).toBeNull()
        await fireEvent.press(screen.getByLabelText('Another date'))
        await waitFor(() => expect(m.anotherDate).toHaveBeenCalledWith(expect.objectContaining({ mint: 'MINT1' })))
      })
    })

    describe('Real', () => {
      beforeEach(() => {
        useStore.setState({ network: 'mainnet' })
        useMatches.setState({ byMint: { MINT1: entry({ network: 'mainnet' }) }, network: 'mainnet' })
      })

      it('Break up opens the sell picker (no unmatch); a 100% sale leaves the profile', async () => {
        // useSwap.sell itself removes the match from the store on a 100% sale (see useSwap tests).
        m.sell.mockImplementation(async (mint: string) => {
          useMatches.getState().remove(mint)
          return true
        })
        await render()
        await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
        await fireEvent.press(screen.getByLabelText('Break up'))
        expect(screen.getByText('Break up with WIF: sell how much?')).toBeTruthy()
        await fireEvent.press(screen.getByLabelText('100%'))
        await waitFor(() => expect(m.router.back).toHaveBeenCalled())
        expect(m.sell).toHaveBeenCalledWith('MINT1', 100, 'WIF')
        expect(m.api.unmatch).not.toHaveBeenCalled()
        expect(useMatches.getState().isMatched('MINT1')).toBe(false)
      })

      it('a partial sell keeps the match', async () => {
        m.sell.mockResolvedValue(true)
        await render()
        await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
        await fireEvent.press(screen.getByLabelText('Break up'))
        await fireEvent.press(screen.getByLabelText('50%'))
        await waitFor(() => expect(m.sell).toHaveBeenCalledWith('MINT1', 50, 'WIF'))
        await act(async () => {})
        expect(useMatches.getState().isMatched('MINT1')).toBe(true)
        expect(m.router.back).not.toHaveBeenCalled()
      })

      it('a failed / cancelled 100% sell keeps the match', async () => {
        m.sell.mockResolvedValue(false)
        await render()
        await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
        await fireEvent.press(screen.getByLabelText('Break up'))
        await fireEvent.press(screen.getByLabelText('100%'))
        await waitFor(() => expect(m.sell).toHaveBeenCalled())
        await act(async () => {})
        expect(useMatches.getState().isMatched('MINT1')).toBe(true)
      })
    })
  })

  describe('opened from the other mode (cross-mode push link)', () => {
    it('a Real match opened in Practice is read-only: banner, no Pass / Crush / Like / Break up; Switch to Real asks first', async () => {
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
      await render()
      await waitFor(() => expect(screen.getByText('This match is in Commit mode')).toBeTruthy())
      expect(m.api.matches).toHaveBeenCalledWith('mainnet')
      expect(screen.getByTestId('since-card')).toBeTruthy()
      expect(screen.getByText(/· Commit$/)).toBeTruthy()
      for (const l of [...swipeLabels, 'Break up', 'Message WIF']) expect(screen.queryByLabelText(l)).toBeNull()
      // The store still belongs to Practice.
      expect(useMatches.getState().network).not.toBe('mainnet')

      await fireEvent.press(screen.getByLabelText('Switch to Commit'))
      expect(screen.getByText('Switch to Commit?')).toBeTruthy()
      await fireEvent.press(screen.getByLabelText('Use real SOL'))
      await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
      expect(useStore.getState().network).toBe('mainnet')
      expect(screen.queryByText('This match is in Commit mode')).toBeNull()
    })

    it('a Practice match opened in Real is read-only; Switch to Practice switches straight away', async () => {
      useStore.setState({ network: 'mainnet' })
      m.params = { mint: 'MINT1', network: 'devnet' }
      m.api.matches.mockImplementation(async (n: string) => ({
        matches: n === 'devnet' ? [{ ...entry(), isSuper: undefined }] : [],
      }))
      await render()
      await waitFor(() => expect(screen.getByText('This match is in Flirt mode')).toBeTruthy())
      expect(screen.getByTestId('since-card')).toBeTruthy()
      // Like would BUY on mainnet: never offered here.
      for (const l of [...swipeLabels, 'Break up']) expect(screen.queryByLabelText(l)).toBeNull()
      await fireEvent.press(screen.getByLabelText('Switch to Flirt'))
      await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
      expect(useStore.getState().network).toBe('devnet')
    })

    it('not matched in the other mode either: still read-only (no swipe actions)', async () => {
      m.params = { mint: 'MINT1', network: 'mainnet' }
      await render()
      await waitFor(() => expect(screen.getByText('This match is in Commit mode')).toBeTruthy())
      for (const l of swipeLabels) expect(screen.queryByLabelText(l)).toBeNull()
    })
  })
})
