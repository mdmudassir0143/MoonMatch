import { describe, expect, it } from 'vitest'
import { copy, relationshipStatus } from '../src/copy'

describe('relationshipStatus', () => {
  it('maps the change since the match to a dating status', () => {
    expect(relationshipStatus(0)).toBe('Still dating')
    expect(relationshipStatus(12.4)).toBe('Still dating')
    expect(relationshipStatus(-0.1)).toBe('Situationship')
    expect(relationshipStatus(-29.99)).toBe('Situationship')
    expect(relationshipStatus(-30)).toBe('Ghosted')
    expect(relationshipStatus(-41)).toBe('Ghosted')
  })

  it('is null when the change is unknown', () => {
    expect(relationshipStatus(null)).toBeNull()
    expect(relationshipStatus(Number.NaN)).toBeNull()
  })
})

describe('copy', () => {
  it('uses the spec vocabulary verbatim', () => {
    expect(copy.pass).toBe('Pass')
    expect(copy.like).toBe('Like')
    expect(copy.crush).toBe('Crush')
    expect(copy.rewind).toBe('Rewind')
    expect(copy.itsAMatch).toBe("It's a Match")
    expect(copy.message).toBe('Message')
    expect(copy.breakUp).toBe('Break up')
    expect(copy.admirers).toBe('Admirers')
    expect(copy.dates).toBe('Dates')
    expect(copy.hallOfFlames).toBe('Hall of Flames')
    expect(copy.topPicks).toBe('Top Picks')
    expect(copy.trendingCrushes).toBe('Trending crushes')
    expect(copy.passport).toBe('Passport')
    expect(copy.dealbreakers).toBe('Dealbreakers')
    expect(copy.status).toEqual({ dating: 'Still dating', situationship: 'Situationship', ghosted: 'Ghosted' })
  })

  it('builds the templated lines', () => {
    expect(copy.messageToken('arc')).toBe('Message arc')
    expect(copy.sendMessage('arc')).toBe('Send arc a message')
    expect(copy.likedEachOther('arc', '$0.0412')).toBe('You and arc liked each other at $0.0412')
  })
})

describe('no emoji in UI chrome', () => {
  it('app and src sources contain no emoji', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs')
    const { join } = await import('node:path')
    const root = join(__dirname, '..')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.tsx?$/.test(name)) files.push(p)
      }
    }
    walk(join(root, 'app'))
    walk(join(root, 'src'))
    const emoji = /\p{Extended_Pictographic}/u
    const offenders = files.filter((f) => emoji.test(readFileSync(f, 'utf8')))
    expect(offenders.map((f) => f.slice(root.length + 1))).toEqual([])
  })
})

describe('no em or en dashes in user-facing sources', () => {
  it('app, src and components sources contain no U+2013 or U+2014', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs')
    const { join } = await import('node:path')
    const root = join(__dirname, '..')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.tsx?$/.test(name)) files.push(p)
      }
    }
    for (const d of ['app', 'src', 'components']) walk(join(root, d))
    const offenders = files.filter((f) => /[\u2013\u2014]/.test(readFileSync(f, 'utf8')))
    expect(offenders.map((f) => f.slice(root.length + 1))).toEqual([])
  })
})
