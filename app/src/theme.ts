/**
 * "Cherry": flat colours only, no gradients. Each colour has exactly one meaning:
 * brand = logo / Like / primary CTAs, up = gains + green flags, down = losses + red flags,
 * crush = Crush + Verified, warn = Rewind + warnings.
 */
const cherry = {
  ink: '#0F0F11',
  surface: '#18181C',
  surface2: '#232329',
  line: '#2C2C33',
  text: '#F5F5F7',
  muted: '#8E8E98',
  brand: '#FF3B5C',
  up: '#3DDC97',
  down: '#FF3B5C',
  crush: '#7C8CFF',
  warn: '#FFC145',
  /** Text on a brand fill. */
  onBrand: '#FFFFFF',
  /** Selected segment of a toggle (Flirt | Commit, Theme) and the text on it. */
  knob: '#3A3A44',
  onKnob: '#F5F5F7',
} as const

export const colors = {
  ...cherry,
  // v1 names, kept as aliases so screens not yet redesigned pick up the Cherry palette.
  bg: cherry.ink,
  surfaceAlt: cherry.surface2,
  border: cherry.line,
  textDim: cherry.muted,
  primary: cherry.brand,
  primaryText: cherry.onBrand,
  red: cherry.down,
  green: cherry.up,
  info: cherry.crush,
} as const

/** Font family names as registered by `useFonts` in the root layout (see `fontAssets`). */
export const fonts = {
  /** Bricolage Grotesque 800: names, titles, big numbers. */
  display: 'BricolageGrotesque_800ExtraBold',
  /** Inter 400: body text. */
  ui: 'Inter_400Regular',
  uiMedium: 'Inter_500Medium',
  uiSemiBold: 'Inter_600SemiBold',
  /** Inter 700: buttons, labels, list titles. */
  uiBold: 'Inter_700Bold',
  /** JetBrains Mono 500: addresses and prices in receipts. */
  mono: 'JetBrainsMono_500Medium',
} as const

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 40 } as const
export const radii = { sm: 8, md: 14, lg: 24, card: 28, button: 20, pill: 999 } as const
export const fontSizes = { xs: 12, sm: 14, md: 16, lg: 20, xl: 28, xxl: 40 } as const

/** Text style presets; spread into a StyleSheet entry. */
export const typography = {
  display: { fontFamily: fonts.display, color: colors.text, letterSpacing: -0.5 },
  title: { fontFamily: fonts.display, color: colors.text, fontSize: 32, letterSpacing: -0.6 },
  body: { fontFamily: fonts.ui, color: colors.text, fontSize: fontSizes.sm },
  label: { fontFamily: fonts.uiBold, color: colors.text, fontSize: fontSizes.sm },
  muted: { fontFamily: fonts.ui, color: colors.muted, fontSize: fontSizes.sm },
  /** Small uppercase section header ("MY RED FLAGS", "NEW MATCHES"). */
  eyebrow: {
    fontFamily: fonts.uiBold,
    color: colors.muted,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  mono: { fontFamily: fonts.mono, color: colors.text, fontSize: 13 },
} as const

/** Per-deck card fills: flat (top and bottom are the same colour, no gradients). */
export const deckGradients = {
  fresh: [colors.surface, colors.surface],
  ai: [colors.surface, colors.surface],
  rwa: [colors.surface, colors.surface],
  pq: [colors.surface, colors.surface],
} as const
/** Lighter and dimmer crush tints for chart slices (Admirers donut): top wallets, then the rest of the top 10. */
export const crushShades = { light: '#A3AEFF', lighter: '#C9D0FF', dim: '#5B5F7A' } as const
export const deckAccent = { fresh: colors.up, ai: colors.crush, rwa: colors.warn, pq: colors.crush } as const
