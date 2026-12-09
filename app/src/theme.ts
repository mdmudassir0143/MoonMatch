/**
 * "Cherry": flat colours only, no gradients. Each colour has exactly one meaning:
 * brand = logo / Like / primary CTAs, up = gains + green flags, down = losses + red flags,
 * crush = Crush + Verified, warn = Rewind + warnings.
 *
 * There are two palettes (dark and light) with the same keys. Screens never import a palette directly: they read
 * the active one through `useTheme()` / `useThemedStyles()` in `useTheme.ts`, so the Settings > Theme choice and
 * the phone's own dark mode apply live.
 */

export type ThemeMode = 'dark' | 'light'

export interface Palette {
  /** App background. */
  ink: string
  /** Same as `ink`; reads better in layout code. */
  bg: string
  surface: string
  surface2: string
  /** Hairlines, borders, empty donut / bar tracks. */
  line: string
  text: string
  muted: string
  brand: string
  up: string
  down: string
  crush: string
  warn: string
  /** Text and icons on a brand fill. Always white. */
  onBrand: string
  /** The user's chat bubble: a deeper brand so its regular body text in `onBrand` passes AA (4.5:1). */
  bubble: string
  /** Selected segment of a toggle (Flirt | Commit, Theme) and the text on it. */
  knob: string
  onKnob: string
  /** Bottom sheets and dialogs. */
  sheet: string
  /** Behind a bottom sheet or dialog. */
  scrim: string
  /** Behind a blocking overlay (sell picker, share preview). */
  scrimStrong: string
  /** A see-through cover in the background colour with text on it (pending swipe checklist over the card). */
  veil: string
  shadow: string
  /** Tinted badge / selected-tile fills: full-colour text sits on these. */
  brandTint: string
  upTint: string
  downTint: string
  crushTint: string
  warnTint: string
  /** Flat fills behind the onboarding logos (Ethereum, Solana): a soft tint of each chain's colour. */
  ethFill: string
  solFill: string
  /** Darkens a token photo so white text on it stays readable (the same in both themes: it sits on a photo). */
  photoDim: string
  /** Page dots over a photo. */
  photoSegment: string
  photoSegmentOn: string
  /** Lighter and dimmer crush tints for chart slices (Admirers donut): top wallets, then the rest of the top 10. */
  crushLight: string
  crushLighter: string
  crushDim: string
}

const dark: Palette = {
  ink: '#0F0F11',
  bg: '#0F0F11',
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
  onBrand: '#FFFFFF',
  bubble: '#D42146',
  knob: '#3A3A44',
  onKnob: '#F5F5F7',
  sheet: '#1C1C22',
  scrim: 'rgba(15,15,17,0.62)',
  scrimStrong: 'rgba(15,15,17,0.8)',
  veil: 'rgba(15,15,17,0.8)',
  shadow: '#000000',
  brandTint: '#FF3B5C1F',
  upTint: '#3DDC971F',
  downTint: '#FF3B5C1F',
  crushTint: '#7C8CFF22',
  warnTint: '#FFC1451F',
  ethFill: '#252B4A',
  solFill: '#231B3B',
  photoDim: 'rgba(0,0,0,0.25)',
  photoSegment: 'rgba(255,255,255,0.33)',
  photoSegmentOn: '#FFFFFF',
  crushLight: '#A3AEFF',
  crushLighter: '#C9D0FF',
  crushDim: '#5B5F7A',
}

/**
 * Light palette from the spec, with four colours darkened so small text in them passes WCAG AA (4.5:1) on every
 * light surface, including surface2 and the tinted badges (see __tests__/contrast.test.ts):
 * up #109A62 -> #087A4C, down #E5284A -> #C9203F, crush #4F5FE8 -> #4A59E0, warn #C98A00 -> #8F6200.
 * Brand keeps the spec's #E5284A: it is a fill under white bold labels and the logo / Like glyph (3:1).
 */
const light: Palette = {
  ink: '#F6F5F2',
  bg: '#F6F5F2',
  surface: '#FFFFFF',
  surface2: '#EFEEEA',
  line: '#E2E0DA',
  text: '#121216',
  muted: '#6B6B76',
  brand: '#E5284A',
  up: '#087A4C',
  down: '#C9203F',
  crush: '#4A59E0',
  warn: '#8F6200',
  onBrand: '#FFFFFF',
  bubble: '#D42146',
  knob: '#FFFFFF',
  onKnob: '#121216',
  sheet: '#FFFFFF',
  scrim: 'rgba(18,18,22,0.35)',
  scrimStrong: 'rgba(18,18,22,0.55)',
  veil: 'rgba(246,245,242,0.9)',
  shadow: '#1A1A22',
  brandTint: '#E5284A14',
  upTint: '#087A4C14',
  downTint: '#C9203F14',
  crushTint: '#4A59E014',
  warnTint: '#8F620014',
  ethFill: '#E4E8FA',
  solFill: '#ECE4FB',
  photoDim: 'rgba(0,0,0,0.25)',
  photoSegment: 'rgba(255,255,255,0.45)',
  photoSegmentOn: '#FFFFFF',
  crushLight: '#8592F0',
  crushLighter: '#B7BFF7',
  crushDim: '#C4C7DA',
}

export const palettes: Record<ThemeMode, Palette> = { dark, light }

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

/** Text style presets for a palette; spread into a StyleSheet entry. */
export function makeTypography(colors: Palette) {
  return {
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
}

export interface Theme {
  mode: ThemeMode
  colors: Palette
  typography: ReturnType<typeof makeTypography>
  /** expo-status-bar / expo-navigation-bar style: light icons on the dark theme, dark icons on the light one. */
  barStyle: 'light' | 'dark'
}

export const themes: Record<ThemeMode, Theme> = {
  dark: { mode: 'dark', colors: dark, typography: makeTypography(dark), barStyle: 'light' },
  light: { mode: 'light', colors: light, typography: makeTypography(light), barStyle: 'dark' },
}
