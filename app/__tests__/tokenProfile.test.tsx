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
  },
  router: { back: vi.fn(), push: vi.fn(), replace: vi.fn(), navigate: vi.fn() },
  params: { mint: 'MINT1' } as Record<string, string>,
  onSwipe: vi.fn(),
  sell: vi.fn(),
  toast: vi.fn(),
  copyAddress: vi.fn(),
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
vi.mock('../src/swap/useSwap', () => ({ useSwap: () => ({ buy: vi.fn(), sell: m.sell }) }))
vi.mock('../src/components/Toast', () => ({ toast: m.toast }))
vi.mock('../src/components/clipboard', () => ({ copyAddress: m.copyAddress }))

import Profile from '../app/token/[mint]'
import { cacheCard, useDismissed } from '../src/deck/cardCache'
import { resetMatches, useMatches, type MatchEntry } from '../src/matches/matchesStore'
import { useStore } from '../src/state/store'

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
      await waitFor(() => expect(screen.getByText('3 of 3 top traders still holding')).toBeTruthy())
      expect(screen.getByText('In')).toBeTruthy()
      expect(screen.getByText('My red flags')).toBeTruthy()
      expect(screen.getByText('Top 10 own 65%')).toBeTruthy()
      expect(screen.getByText('My top admirers')).toBeTruthy()
      expect(screen.getByText('Recent dates')).toBeTruthy()
      expect(screen.getByText('$1.50')).toBeTruthy()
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
      expect(screen.getByText('Matched 2d ago · Practice')).toBeTruthy()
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
      await waitFor(() => expect(screen.getByText('This match is in Real mode')).toBeTruthy())
      expect(m.api.matches).toHaveBeenCalledWith('mainnet')
      expect(screen.getByTestId('since-card')).toBeTruthy()
      expect(screen.getByText(/· Real$/)).toBeTruthy()
      for (const l of [...swipeLabels, 'Break up', 'Message WIF']) expect(screen.queryByLabelText(l)).toBeNull()
      // The store still belongs to Practice.
      expect(useMatches.getState().network).not.toBe('mainnet')

      await fireEvent.press(screen.getByLabelText('Switch to Real'))
      expect(screen.getByText('Switch to Real mode?')).toBeTruthy()
      await fireEvent.press(screen.getByLabelText('Use real SOL'))
      await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
      expect(useStore.getState().network).toBe('mainnet')
      expect(screen.queryByText('This match is in Real mode')).toBeNull()
    })

    it('a Practice match opened in Real is read-only; Switch to Practice switches straight away', async () => {
      useStore.setState({ network: 'mainnet' })
      m.params = { mint: 'MINT1', network: 'devnet' }
      m.api.matches.mockImplementation(async (n: string) => ({
        matches: n === 'devnet' ? [{ ...entry(), isSuper: undefined }] : [],
      }))
      await render()
      await waitFor(() => expect(screen.getByText('This match is in Practice mode')).toBeTruthy())
      expect(screen.getByTestId('since-card')).toBeTruthy()
      // Like would BUY on mainnet: never offered here.
      for (const l of [...swipeLabels, 'Break up']) expect(screen.queryByLabelText(l)).toBeNull()
      await fireEvent.press(screen.getByLabelText('Switch to Practice'))
      await waitFor(() => expect(screen.getByLabelText('Break up')).toBeTruthy())
      expect(useStore.getState().network).toBe('devnet')
    })

    it('not matched in the other mode either: still read-only (no swipe actions)', async () => {
      m.params = { mint: 'MINT1', network: 'mainnet' }
      await render()
      await waitFor(() => expect(screen.getByText('This match is in Real mode')).toBeTruthy())
      for (const l of swipeLabels) expect(screen.queryByLabelText(l)).toBeNull()
    })
  })

  describe('prompt cards', () => {
    const holders = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        address: `Addr${i}abcdefghijklmnopq${i}`,
        pct: 20 - i,
        label: i === 0 ? 'LP' : null,
      }))

    it('red flags: accent card with a count badge and one row per flag', async () => {
      m.api.token.mockResolvedValue({
        ...card,
        flags: [
          { id: 'top10_concentration', tone: 'red', label: 'Top 10 own 65%' },
          { id: 'mint_authority', tone: 'red', label: 'Can mint more' },
        ],
      })
      await render()
      await waitFor(() => expect(screen.getByText('Can mint more')).toBeTruthy())
      expect(screen.getByLabelText('2 red flags')).toBeTruthy()
      expect(screen.getByText('Top 10 own 65%')).toBeTruthy()
    })

    it('red flags: "None that I know of" with no count badge', async () => {
      const clean = { ...card, flags: [] }
      cacheCard(clean)
      m.api.token.mockResolvedValue(clean)
      await render()
      await waitFor(() => expect(screen.getByText('None that I know of')).toBeTruthy())
      expect(screen.queryByLabelText(/red flags?$/)).toBeNull()
      expect(screen.getByText('Nothing to brag about yet')).toBeTruthy()
    })

    it('green flags: GT score is a whole-number header pill, not a row', async () => {
      const good = {
        ...card,
        gtScore: 93.7,
        flags: [
          { id: 'no_mint_authority' as const, tone: 'green' as const, label: 'No mint authority' },
          { id: 'gt_score_high' as const, tone: 'green' as const, label: 'GT Score 94' },
        ],
      }
      cacheCard(good)
      m.api.token.mockResolvedValue(good)
      await render()
      await waitFor(() => expect(screen.getByText('GT 94')).toBeTruthy())
      expect(screen.getByText('No mint authority')).toBeTruthy()
      expect(screen.queryByText('GT Score 94')).toBeNull()
    })

    it('smart money: verdict pill, explanation and in/out dots', async () => {
      m.api.smartMoney.mockResolvedValue({ verdict: 'split', label: 'x', provenIn: 2, provenTotal: 3 })
      await render()
      await waitFor(() => expect(screen.getByText('2 of 3 top traders still holding')).toBeTruthy())
      expect(screen.getByText('Split')).toBeTruthy()
      expect(screen.getAllByTestId('dot-in')).toHaveLength(2)
      expect(screen.getAllByTestId('dot-out')).toHaveLength(1)
    })

    it('smart money: unknown shows "Not sure" and no dots', async () => {
      m.api.smartMoney.mockResolvedValue({
        verdict: 'unknown',
        label: 'Not enough trader history',
        provenIn: 0,
        provenTotal: 0,
      })
      await render()
      await waitFor(() => expect(screen.getByText('Not enough trader history')).toBeTruthy())
      expect(screen.getByText('Not sure')).toBeTruthy()
      expect(screen.queryByTestId('smart-dots')).toBeNull()
    })

    it('admirers: top 5 ranked rows with bars; Show all expands to 10 and back', async () => {
      m.api.holders.mockResolvedValue({ holders: holders(10) })
      await render()
      await waitFor(() => expect(screen.getByTestId('admirer-5')).toBeTruthy())
      expect(screen.queryByTestId('admirer-6')).toBeNull()
      expect(screen.getByText('20.0%')).toBeTruthy()
      expect(screen.getByText('LP')).toBeTruthy()
      // Bars are scaled against 100%, with a 4px minimum for any non-zero share.
      expect(screen.getByTestId('admirer-bar-1').props.style).toEqual(
        expect.arrayContaining([expect.objectContaining({ width: '20%', minWidth: 4 })]),
      )
      await fireEvent.press(screen.getByText('Show all 10'))
      expect(screen.getByTestId('admirer-10')).toBeTruthy()
      await fireEvent.press(screen.getByText('Show less'))
      expect(screen.queryByTestId('admirer-6')).toBeNull()
    })

    it('admirers: tapping an address copies the full address', async () => {
      m.api.holders.mockResolvedValue({ holders: holders(2) })
      await render()
      await waitFor(() => expect(screen.getByTestId('admirer-2')).toBeTruthy())
      expect(screen.queryByText('Show all 2')).toBeNull()
      await fireEvent.press(screen.getByLabelText(/^Copy address of admirer 1,/))
      expect(m.copyAddress).toHaveBeenCalledWith('Addr0abcdefghijklmnopq0')
    })

    it('admirers: empty, loading and error states', async () => {
      m.api.holders.mockResolvedValue({ holders: [] })
      await render()
      await waitFor(() => expect(screen.getByText('Not public yet')).toBeTruthy())
      await cleanup()

      m.api.holders.mockReturnValue(new Promise(() => {}))
      await render()
      await waitFor(() => expect(screen.getAllByTestId('prompt-skeleton').length).toBeGreaterThan(0))
      await cleanup()

      m.api.holders.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ holders: holders(1) })
      await render()
      await waitFor(() => expect(screen.getByLabelText('Retry admirers')).toBeTruthy())
      await fireEvent.press(screen.getByLabelText('Retry admirers'))
      await waitFor(() => expect(screen.getByTestId('admirer-1')).toBeTruthy())
    })
  })
})
