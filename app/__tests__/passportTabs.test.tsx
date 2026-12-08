import { fireEvent, render, screen } from '@testing-library/react-native'
import { describe, expect, it, vi } from 'vitest'
import { DECK_ORDER, PassportTabs, deckEmptyCopy } from '../src/deck/PassportTabs'

describe('Passport tabs', () => {
  it('orders Fresh, PQ, AI, RWAs', async () => {
    expect(DECK_ORDER).toEqual(['fresh', 'pq', 'ai', 'rwa'])
    await render(<PassportTabs value="fresh" onChange={() => {}} />)
    const labels = screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)
    expect(labels).toEqual(['Fresh', 'PQ', 'AI', 'RWAs'])
  })

  it('selecting PQ switches to the pq deck', async () => {
    const onChange = vi.fn()
    await render(<PassportTabs value="fresh" onChange={onChange} />)
    await fireEvent.press(screen.getByLabelText('PQ'))
    expect(onChange).toHaveBeenCalledWith('pq')
  })

  it('PQ has its own empty state; other decks keep the dealbreakers one', () => {
    expect(deckEmptyCopy('pq')).toBe('Only a few quantum-resistant tokens live on Solana. Check back soon.')
    expect(deckEmptyCopy('fresh')).toBe('No more tokens match your dealbreakers')
  })
})
