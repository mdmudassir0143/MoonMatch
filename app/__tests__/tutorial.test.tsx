import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/test-utils'

const m = vi.hoisted(() => ({ notify: vi.fn(async () => {}), reduced: false }))

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('expo-image', async () => {
  const { View } = await import('react-native')
  return { Image: View }
})
vi.mock('expo-haptics', () => ({
  impactAsync: async () => {},
  notificationAsync: m.notify,
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}))
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...a: unknown[]) => void, ...a: unknown[]) => fn(...a) }))
// Gesture handler v3 hooks are not in the test preset: the pan is inert; the card's accessibility actions drive it.
vi.mock('react-native-gesture-handler', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePanGesture: () => ({}),
  GestureDetector: ({ children }: { children: unknown }) => children,
}))
vi.mock('react-native-reanimated', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useReducedMotion: () => m.reduced,
}))

import Tutorial from '../app/tutorial'
import { routeGuards } from '../src/state/routeGuards'
import { useStore } from '../src/state/store'

const swipe = async (actionName: 'swipeLeft' | 'swipeRight' | 'swipeUp') => {
  await act(async () => {
    fireEvent(screen.getByTestId('practice-card'), 'accessibilityAction', { nativeEvent: { actionName } })
  })
}

const segmentsOn = () =>
  [0, 1, 2, 3].map((i) => screen.getByTestId(`progress-${i}`).props.accessibilityState?.selected === true)

describe('interactive onboarding', () => {
  beforeEach(() => {
    useStore.setState({ ...useStore.getInitialState(), jwt: 'j', wallet: 'W' }, true)
    m.notify.mockClear()
    m.reduced = false
  })

  it('step 1 says hello with the 3-line subtitle', async () => {
    await renderWithProviders(<Tutorial />)
    expect(screen.getByText('moonmatch')).toBeTruthy()
    expect(
      screen.getByText('Tinder for tokens.\nNew Solana tokens, one card at a time,\nwith the red flags up front.'),
    ).toBeTruthy()
    expect(screen.getByTestId('hello-heart')).toBeTruthy()
    expect(segmentsOn()).toEqual([true, false, false, false])
  })

  it('walks through: pass on Ethereum, date Solana, then setup', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('Show me how'))
    expect(screen.getByText('Not your type?')).toBeTruthy()
    expect(screen.getByText('Ethereum')).toBeTruthy()
    expect(screen.getByText('ETH · the chain next door')).toBeTruthy()
    expect(screen.getByText('Drag the card left')).toBeTruthy()
    expect(segmentsOn()).toEqual([true, true, false, false])

    // Wrong way: amber hint, card stays, no advance.
    await swipe('swipeRight')
    expect(screen.getByText('Other way: drag left')).toBeTruthy()
    expect(screen.getByTestId('hint-icon-wrong')).toBeTruthy()
    expect(screen.getByText('Ethereum')).toBeTruthy()

    await swipe('swipeLeft')
    expect(screen.getByText('Nice. Passed.')).toBeTruthy()
    expect(screen.getByTestId('hint-icon-ok')).toBeTruthy()
    expect(m.notify).toHaveBeenCalledWith('success')
    await waitFor(() => expect(screen.getByText('Like what you see?')).toBeTruthy(), { timeout: 2000 })

    expect(screen.getByText('Solana')).toBeTruthy()
    expect(screen.getByText('SOL · the chain Moonmatch runs on')).toBeTruthy()
    expect(screen.getByText('Drag the card right')).toBeTruthy()
    await swipe('swipeLeft')
    expect(screen.getByText('Other way: drag right')).toBeTruthy()
    await swipe('swipeRight')
    expect(screen.getByText("Nice. It's a date.")).toBeTruthy()
    await waitFor(() => expect(screen.getByText('How do you want to play?')).toBeTruthy(), { timeout: 2000 })
    expect(segmentsOn()).toEqual([true, true, true, true])
  })

  it('uses the bundled logo (no network fetch) and still falls back to an initial if it fails', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('Show me how'))
    const source = screen.getByTestId('practice-photo').props.source
    expect(typeof source === 'object' && source !== null && 'uri' in source).toBe(false)
    await act(async () => {
      fireEvent(screen.getByTestId('practice-photo'), 'error')
    })
    expect(screen.queryByTestId('practice-photo')).toBeNull()
    expect(screen.getByTestId('practice-initial')).toBeTruthy()
    expect(screen.getByText('E')).toBeTruthy()
  })

  it('a Crush (up) also completes the date step', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('Show me how'))
    await swipe('swipeLeft')
    await waitFor(() => expect(screen.getByText('Solana')).toBeTruthy(), { timeout: 2000 })
    await swipe('swipeUp')
    expect(screen.getByText("Nice. It's a date.")).toBeTruthy()
  })

  it('up does not pass on the pass step', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('Show me how'))
    await swipe('swipeUp')
    expect(screen.getByText('Drag the card left')).toBeTruthy()
  })

  it('"I know Tinder, skip" jumps to setup', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('I know Tinder, skip'))
    expect(screen.getByText('How do you want to play?')).toBeTruthy()
    expect(screen.getByText('Free. $1,000 of play money, saved on Solana devnet. Start here.')).toBeTruthy()
    expect(screen.getByText('Real SOL. Every date buys a little of the token. You confirm each one.')).toBeTruthy()
    expect(screen.getByText('What are you into?')).toBeTruthy()
  })

  it('setup: Flirt and Fresh preselected; the last deck cannot be turned off', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('I know Tinder, skip'))
    expect(screen.getByLabelText('Flirt').props.accessibilityState.checked).toBe(true)
    expect(screen.getByLabelText('Commit').props.accessibilityState.checked).toBe(false)
    expect(screen.getByLabelText('Fresh').props.accessibilityState.checked).toBe(true)
    expect(screen.getByLabelText('AI').props.accessibilityState.checked).toBe(false)
    await fireEvent.press(screen.getByLabelText('Fresh'))
    expect(screen.getByLabelText('Fresh').props.accessibilityState.checked).toBe(true)
    await fireEvent.press(screen.getByLabelText('AI'))
    await fireEvent.press(screen.getByLabelText('Fresh'))
    expect(screen.getByLabelText('Fresh').props.accessibilityState.checked).toBe(false)
    expect(screen.getByLabelText('AI').props.accessibilityState.checked).toBe(true)
  })

  it('Start swiping in Flirt opens the first chosen deck in deck order and marks onboarding shown', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('I know Tinder, skip'))
    await fireEvent.press(screen.getByLabelText('RWAs'))
    await fireEvent.press(screen.getByLabelText('AI'))
    await fireEvent.press(screen.getByLabelText('Fresh'))
    await fireEvent.press(screen.getByText('Start swiping'))
    await waitFor(() => expect(useStore.getState().tutorialSeen).toBe(true))
    expect(useStore.getState().network).toBe('devnet')
    expect(useStore.getState().activeDeck).toBe('ai')
  })

  it('Commit shows the Commit warning; confirming switches to mainnet', async () => {
    await renderWithProviders(<Tutorial />)
    await fireEvent.press(screen.getByText('I know Tinder, skip'))
    await fireEvent.press(screen.getByLabelText('Commit'))
    expect(screen.getByLabelText('Commit').props.accessibilityState.checked).toBe(true)
    await fireEvent.press(screen.getByText('Start swiping'))
    expect(await screen.findByText('Switch to Commit?')).toBeTruthy()
    expect(useStore.getState().tutorialSeen).toBe(false)
    await fireEvent.press(screen.getByText('Use real SOL'))
    await waitFor(() => expect(useStore.getState().tutorialSeen).toBe(true))
    expect(useStore.getState().network).toBe('mainnet')
  })

  for (const [how, dismiss] of [
    ['Cancel', () => fireEvent.press(screen.getByTestId('dialog-cancel'))],
    ['a scrim tap', () => fireEvent.press(screen.getByTestId('dialog-scrim', { includeHiddenElements: true }))],
    ['back', () => fireEvent(screen.getByTestId('dialog'), 'requestClose')],
  ] as const) {
    it(`Commit, then ${how} on the warning: stays on setup with Flirt re-selected`, async () => {
      await renderWithProviders(<Tutorial />)
      await fireEvent.press(screen.getByText('I know Tinder, skip'))
      await fireEvent.press(screen.getByLabelText('AI'))
      await fireEvent.press(screen.getByLabelText('Fresh'))
      await fireEvent.press(screen.getByLabelText('Commit'))
      await fireEvent.press(screen.getByText('Start swiping'))
      await screen.findByText('Switch to Commit?')
      await act(async () => {
        await dismiss()
      })
      await waitFor(() => expect(screen.getByLabelText('Flirt').props.accessibilityState.checked).toBe(true))
      expect(screen.queryByText('Switch to Commit?')).toBeNull()
      expect(screen.getByText('How do you want to play?')).toBeTruthy()
      expect(screen.getByLabelText('Commit').props.accessibilityState.checked).toBe(false)
      expect(screen.getByLabelText('AI').props.accessibilityState.checked).toBe(true)
      expect(screen.getByLabelText('Fresh').props.accessibilityState.checked).toBe(false)
      const st = useStore.getState()
      expect(st.tutorialSeen).toBe(false)
      expect(st.network).toBe('devnet')
      expect(st.activeDeck).toBe('fresh')
      // Starting again in Flirt finishes without the warning.
      await fireEvent.press(screen.getByText('Start swiping'))
      await waitFor(() => expect(useStore.getState().tutorialSeen).toBe(true))
      expect(useStore.getState().activeDeck).toBe('ai')
    })
  }

  it('renders with reduced motion on', async () => {
    m.reduced = true
    await renderWithProviders(<Tutorial />)
    expect(screen.getByTestId('hello-heart')).toBeTruthy()
  })

  it('onboarding shown persists per install and survives logout', async () => {
    useStore.getState().markTutorialSeen()
    await new Promise((r) => setTimeout(r, 0))
    const raw = await AsyncStorage.getItem('moonmatch.store')
    expect(JSON.parse(raw ?? '{}').state.tutorialSeen).toBe(true)
    useStore.getState().logout()
    expect(useStore.getState().tutorialSeen).toBe(true)
  })
})

describe('route guards', () => {
  it('signed out: only onboarding', () => {
    expect(routeGuards(false, false)).toEqual({ onboarding: true, tutorial: false, app: false })
    expect(routeGuards(false, true)).toEqual({ onboarding: true, tutorial: false, app: false })
  })

  it('first sign-in: the tutorial once, then the app', () => {
    expect(routeGuards(true, false)).toEqual({ onboarding: false, tutorial: true, app: false })
    expect(routeGuards(true, true)).toEqual({ onboarding: false, tutorial: false, app: true })
  })
})
