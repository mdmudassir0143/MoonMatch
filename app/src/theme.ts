export const colors = {
  bg: '#0B0B12',
  surface: '#161622',
  surfaceAlt: '#1F1F2E',
  border: '#2A2A3C',
  text: '#F5F5FA',
  textDim: '#9A9AB0',
  primary: '#9945FF',
  primaryText: '#FFFFFF',
  red: '#FF4D6A',
  green: '#19FB9B',
  info: '#4DA3FF',
} as const

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 40 } as const
export const radii = { sm: 8, md: 14, lg: 24, pill: 999 } as const
export const fontSizes = { xs: 12, sm: 14, md: 16, lg: 20, xl: 28, xxl: 40 } as const

/** Per-deck card washes: [top, bottom] fading into the surface. */
export const deckGradients = {
  fresh: ['#2B1458', '#0F2A2B'],
  ai: ['#14275E', '#3A1450'],
  rwa: ['#4A3510', '#10302A'],
} as const
export const deckAccent = { fresh: colors.green, ai: colors.info, rwa: '#FFC857' } as const
