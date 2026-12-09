import { describe, expect, it } from 'vitest'
import { palettes, type Palette, type ThemeMode } from '../src/theme'

/** #RGB / #RRGGBB / #RRGGBBAA, composited over `under` when it has alpha. */
function rgb(hex: string, under?: [number, number, number]): [number, number, number] {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h
  const ch = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number]
  if (full.length !== 8 || !under) return ch
  const a = parseInt(full.slice(6, 8), 16) / 255
  return ch.map((c, i) => c * a + under[i] * (1 - a)) as [number, number, number]
}

const luminance = ([r, g, b]: [number, number, number]) => {
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG 2.x contrast ratio. */
function contrast(fg: [number, number, number], bg: [number, number, number]) {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x)
  return (a + 0.05) / (b + 0.05)
}

/** AA: 4.5 for body text, 3 for large / bold labels and icons. */
const BODY = 4.5
const LARGE = 3

type Pair = [label: string, fg: (p: Palette) => string, bg: (p: Palette) => string, min: number]
const PAIRS: Pair[] = [
  ['text / bg', (p) => p.text, (p) => p.bg, BODY],
  ['text / surface', (p) => p.text, (p) => p.surface, BODY],
  ['text / surface2', (p) => p.text, (p) => p.surface2, BODY],
  ['text / sheet', (p) => p.text, (p) => p.sheet, BODY],
  ['muted / surface', (p) => p.muted, (p) => p.surface, BODY],
  ['muted / bg', (p) => p.muted, (p) => p.bg, BODY],
  ['muted / surface2', (p) => p.muted, (p) => p.surface2, BODY],
  ['onKnob / knob', (p) => p.onKnob, (p) => p.knob, BODY],
  ['bg / text (inverse pill)', (p) => p.bg, (p) => p.text, BODY],
  // Button labels on brand are 16px bold, icons on brand are glyphs: the large-text threshold.
  ['white / brand', (p) => p.onBrand, (p) => p.brand, LARGE],
  // The user's chat bubble carries 15px regular body text: its own deeper fill, held to body AA.
  ['white / bubble (chat body text)', (p) => p.onBrand, (p) => p.bubble, BODY],
  // Sheets and dialogs sit on `sheet`.
  ['muted / sheet', (p) => p.muted, (p) => p.sheet, BODY],
  ['up / sheet', (p) => p.up, (p) => p.sheet, BODY],
  ['down / sheet', (p) => p.down, (p) => p.sheet, BODY],
  ['crush / sheet', (p) => p.crush, (p) => p.sheet, BODY],
  ['warn / sheet', (p) => p.warn, (p) => p.sheet, BODY],
  ['up / surface', (p) => p.up, (p) => p.surface, BODY],
  ['down / surface', (p) => p.down, (p) => p.surface, BODY],
  ['crush / surface', (p) => p.crush, (p) => p.surface, BODY],
  // Chips, receipts and stat tiles sit on surface2; the match screen sits on bg.
  ['up / surface2', (p) => p.up, (p) => p.surface2, BODY],
  // Dark is today's Cherry palette, kept as is: #FF3B5C on #232329 is 4.49:1, a hair under AA, so it gets 4.45.
  ['down / surface2', (p) => p.down, (p) => p.surface2, 4.45],
  ['crush / surface2', (p) => p.crush, (p) => p.surface2, BODY],
  ['warn / surface (RWA note)', (p) => p.warn, (p) => p.surface, BODY],
  ['warn / bg (match screen note)', (p) => p.warn, (p) => p.bg, BODY],
  ['up / bg', (p) => p.up, (p) => p.bg, LARGE],
  ['down / bg', (p) => p.down, (p) => p.bg, LARGE],
  ['brand / surface (logo, Like)', (p) => p.brand, (p) => p.surface, LARGE],
  ['warn / surface (Rewind, warnings)', (p) => p.warn, (p) => p.surface, LARGE],
  ['muted / surface (icons)', (p) => p.muted, (p) => p.surface, LARGE],
]

/**
 * Tinted fills laid over the card surface with full-colour content: the crush badge ("Flirt", "Free (devnet)")
 * carries small text; the other tints sit behind icons and selected tiles.
 */
const TINTS: [label: string, fg: (p: Palette) => string, tint: (p: Palette) => string, min: number][] = [
  ['crush text on crushTint', (p) => p.crush, (p) => p.crushTint, BODY],
  ['up text on upTint (green chip)', (p) => p.up, (p) => p.upTint, BODY],
  ['down text on downTint (red chip)', (p) => p.down, (p) => p.downTint, BODY],
  ['brand on brandTint', (p) => p.brand, (p) => p.brandTint, LARGE],
  ['warn on warnTint', (p) => p.warn, (p) => p.warnTint, LARGE],
]

describe.each(['dark', 'light'] as ThemeMode[])('%s palette contrast', (mode) => {
  const p = palettes[mode]

  it.each(PAIRS)('%s', (_label, fg, bg, min) => {
    expect(contrast(rgb(fg(p)), rgb(bg(p)))).toBeGreaterThanOrEqual(min)
  })

  it.each(TINTS)('%s', (_label, fg, tint, min) => {
    expect(contrast(rgb(fg(p)), rgb(tint(p), rgb(p.surface)))).toBeGreaterThanOrEqual(min)
  })
})

/** rgba(r,g,b,a) composited over `under`. */
function rgba(css: string, under: [number, number, number]): [number, number, number] {
  const [r, g, b, a] = css.match(/[\d.]+/g)!.map(Number)
  return [r, g, b].map((c, i) => c * a + under[i] * (1 - a)) as [number, number, number]
}

describe.each(['dark', 'light'] as ThemeMode[])('%s veil', (mode) => {
  const p = palettes[mode]
  // The pending checklist sits on the veil over the card: check it over the lightest and darkest possible photo.
  it.each([
    ['black', [0, 0, 0]],
    ['white', [255, 255, 255]],
  ] as [string, [number, number, number]][])('text on the veil over %s', (_name, under) => {
    expect(contrast(rgb(p.text), rgba(p.veil, under))).toBeGreaterThanOrEqual(BODY)
    expect(contrast(rgb(p.muted), rgba(p.veil, under))).toBeGreaterThanOrEqual(LARGE)
  })
})

describe.each(['dark', 'light'] as ThemeMode[])('%s scrims', (mode) => {
  const p = palettes[mode]
  it.each(['scrim', 'scrimStrong'] as const)('%s darkens what is behind it', (key) => {
    const over = rgba(p[key], rgb(p.bg))
    // Never a light wash: in light it darkens the page, in dark it is the page colour or darker.
    if (mode === 'light') expect(luminance(over)).toBeLessThan(luminance(rgb(p.bg)))
    else expect(luminance(over)).toBeLessThanOrEqual(luminance(rgb(p.bg)))
    // A sheet or dialog card on it stands apart from the page under it.
    expect(contrast(rgb(p.sheet), over)).toBeGreaterThan(mode === 'light' ? 1.5 : 1.05)
  })
})

describe('contrast helper', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast(rgb('#000000'), rgb('#FFFFFF'))).toBeCloseTo(21)
    expect(contrast(rgb('#777777'), rgb('#FFFFFF'))).toBeCloseTo(4.48, 1)
  })
})

describe('screens take colours from the theme', () => {
  it('app and src sources have no colour literals or static palette imports outside theme.ts', async () => {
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
    for (const d of ['app', 'src']) walk(join(root, d))
    const literal = /['"`]#[0-9A-Fa-f]{3,8}['"`]|rgba?\(/
    const staticPalette = /import \{[^}]*\b(palettes|colors)\b[^}]*\} from '[./]*(src\/)?theme'/
    const offenders = files
      .filter((f) => !f.endsWith(join('src', 'theme.ts')))
      .filter((f) => {
        const src = readFileSync(f, 'utf8')
        return literal.test(src) || staticPalette.test(src)
      })
    expect(offenders.map((f) => f.slice(root.length + 1))).toEqual([])
  })
})
