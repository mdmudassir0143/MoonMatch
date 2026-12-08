import { DEFAULT_DEALBREAKERS } from '@moonmatch/shared'
import { fireEvent, render, screen } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))

import { FiltersSheet, stepIndexForX, stepsWith } from '../src/deck/FiltersSheet'
import { useStore } from '../src/state/store'

describe('FiltersSheet', () => {
  const onClose = vi.fn()
  beforeEach(() => {
    onClose.mockClear()
    useStore.setState({
      dealbreakers: {
        minLiquidityUsd: 10_000,
        maxTop10Pct: null,
        hideMintAuthority: true,
        hideFreezeAuthority: true,
        hideHoneypots: true,
        minPoolAgeHours: 0,
      },
    })
  })

  it('shows every dealbreaker with its current value', async () => {
    await render(<FiltersSheet visible onClose={onClose} />)
    expect(screen.getByText('Dealbreakers — never show me tokens that…')).toBeTruthy()
    for (const label of ['Can still mint more', 'Can freeze my wallet', 'Look like honeypots']) {
      expect(screen.getByText(label)).toBeTruthy()
    }
    expect(screen.getByText('$10K')).toBeTruthy()
    expect(screen.getByText('Off')).toBeTruthy()
    expect(screen.getByText('0 h')).toBeTruthy()
  })

  it('edits all fields and applies them with Show tokens', async () => {
    await render(<FiltersSheet visible onClose={onClose} />)
    await fireEvent(screen.getByLabelText('Can still mint more'), 'valueChange', false)
    await fireEvent(screen.getByLabelText('Can freeze my wallet'), 'valueChange', false)
    await fireEvent(screen.getByLabelText('Look like honeypots'), 'valueChange', false)
    await fireEvent(screen.getByLabelText('Min liquidity'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
    await fireEvent(screen.getByLabelText('Max top-10 ownership'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
    await fireEvent(screen.getByLabelText('Min age'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    })
    await fireEvent.press(screen.getByText('Show tokens'))
    expect(useStore.getState().dealbreakers).toEqual({
      minLiquidityUsd: 25_000,
      maxTop10Pct: 90,
      hideMintAuthority: false,
      hideFreezeAuthority: false,
      hideHoneypots: false,
      minPoolAgeHours: 1,
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('closing without Show tokens leaves the dealbreakers alone', async () => {
    const before = useStore.getState().dealbreakers
    await render(<FiltersSheet visible onClose={onClose} />)
    await fireEvent(screen.getByLabelText('Look like honeypots'), 'valueChange', false)
    await fireEvent.press(screen.getByLabelText('Close filters'))
    expect(useStore.getState().dealbreakers).toBe(before)
    expect(onClose).toHaveBeenCalled()
  })

  it('unchanged dealbreakers are not re-set (that would reset the deck)', async () => {
    const before = useStore.getState().dealbreakers
    await render(<FiltersSheet visible onClose={onClose} />)
    await fireEvent.press(screen.getByText('Show tokens'))
    expect(useStore.getState().dealbreakers).toBe(before)
  })

  it('stepsWith keeps a custom value from Settings on the slider', () => {
    expect(stepsWith([0, 10, 20], 15)).toEqual([0, 10, 15, 20])
    expect(stepsWith([0, 10, 20], 10)).toEqual([0, 10, 20])
    expect(DEFAULT_DEALBREAKERS).toBeTruthy()
  })

  it('stepIndexForX maps a track x to the nearest step, clamped', () => {
    expect(stepIndexForX(0, 280, 8)).toBe(0)
    expect(stepIndexForX(280, 280, 8)).toBe(7)
    expect(stepIndexForX(140, 280, 8)).toBe(4)
    expect(stepIndexForX(-30, 280, 8)).toBe(0)
    expect(stepIndexForX(999, 280, 8)).toBe(7)
    expect(stepIndexForX(100, 0, 8)).toBe(0)
  })

  it('dragging measures from the track, not from the touched child (thumb)', async () => {
    await render(<FiltersSheet visible onClose={onClose} />)
    const track = screen.getByLabelText('Min liquidity')
    await fireEvent(track, 'layout', { nativeEvent: { layout: { width: 280, height: 28, x: 0, y: 0 } } })
    // Touch the track at x 280 (page x 300): last step.
    await fireEvent(track, 'responderGrant', { nativeEvent: { locationX: 280, pageX: 300 } })
    expect(screen.getByText('$250K')).toBeTruthy()
    // Drag back to page x 20 + 120 = track x 120 (≈ step 3) even if the event's locationX is the thumb-relative 2.
    await fireEvent(track, 'responderMove', { nativeEvent: { locationX: 2, pageX: 140 } })
    expect(screen.getByText('$10K')).toBeTruthy()
    // The rail, fill and thumb never take the touch themselves.
    const children = track.children as unknown as { props: { pointerEvents?: string } }[]
    expect(children).toHaveLength(3)
    for (const child of children) {
      expect(child.props.pointerEvents).toBe('none')
    }
  })
})
