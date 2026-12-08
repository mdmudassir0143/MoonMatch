import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, screen } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

import Tutorial from '../app/tutorial'
import { routeGuards } from '../src/state/routeGuards'
import { useStore } from '../src/state/store'

describe('tutorial', () => {
  beforeEach(() => {
    useStore.setState({ ...useStore.getInitialState(), jwt: 'j', wallet: 'W' }, true)
  })

  it('walks through 3 cards and marks the tutorial seen at the end', async () => {
    await render(<Tutorial />)
    expect(screen.getByText('Tinder for tokens')).toBeTruthy()
    expect(screen.getByText('No mint authority')).toBeTruthy()
    expect(screen.getByText('Top 10 own 65%')).toBeTruthy()
    await fireEvent.press(screen.getByText('Next'))
    expect(screen.getByText('Swipe to choose')).toBeTruthy()
    expect(screen.getByText(/Swipe up to crush, a strong like/)).toBeTruthy()
    await fireEvent.press(screen.getByText('Next'))
    expect(screen.getByText('Practice or Real')).toBeTruthy()
    expect(useStore.getState().tutorialSeen).toBe(false)
    await fireEvent.press(screen.getByText('Start swiping'))
    expect(useStore.getState().tutorialSeen).toBe(true)
  })

  it('Skip marks it seen straight away', async () => {
    await render(<Tutorial />)
    await fireEvent.press(screen.getByText('Skip'))
    expect(useStore.getState().tutorialSeen).toBe(true)
  })

  it('tutorialSeen persists per install and survives logout', async () => {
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
