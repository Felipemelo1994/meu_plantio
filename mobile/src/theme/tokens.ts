/**
 * Tokens extraídos do Figma (página V2.0 do MeuPlantio).
 * Verdes da marca, status de adubamento e tipografia Poppins.
 */
export const brand = {
  green: '#077E41',
  greenDark: '#026B35',
  greenLight: '#23A763',
  sage: '#94BF9D',
  sageDark: '#3D7E4A',
  mint: '#C6F1CF',
  lime: '#E6FFBE',
  warning: '#EFA000',
  danger: '#FF6F6F',
} as const;

export const palette = {
  light: {
    background: '#F5F7F2',
    backgroundAccent: ['#EEEEEE', '#EBF5DC', '#E6FFBE'] as const,
    text: '#1B1F1C',
    textSecondary: '#424A57',
    textMuted: '#78808D',
    placeholder: '#999999',
    border: 'rgba(255,255,255,0.65)',
    hairline: 'rgba(0,0,0,0.08)',
    glassTint: 'rgba(255,255,255,0.55)',
    glassTintStrong: 'rgba(255,255,255,0.78)',
    glassHighlight: ['rgba(255,255,255,0.85)', 'rgba(255,255,255,0.05)'] as const,
    scrim: 'rgba(20,30,24,0.28)',
    shadow: '#1E3A28',
  },
  dark: {
    background: '#0B1410',
    backgroundAccent: ['#0B1410', '#10241A', '#163322'] as const,
    text: '#F2F5F1',
    textSecondary: '#C9D1CB',
    textMuted: '#8D998F',
    placeholder: '#7C877F',
    border: 'rgba(255,255,255,0.16)',
    hairline: 'rgba(255,255,255,0.08)',
    glassTint: 'rgba(28,40,33,0.55)',
    glassTintStrong: 'rgba(28,40,33,0.82)',
    glassHighlight: ['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.0)'] as const,
    scrim: 'rgba(0,0,0,0.5)',
    shadow: '#000000',
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type Palette = (typeof palette)[ColorScheme];

export const radius = { sm: 8, md: 15, lg: 20, xl: 28, pill: 999 } as const;
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const fonts = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
} as const;

export const type = {
  display: { fontFamily: fonts.bold, fontSize: 50, lineHeight: 58 },
  title: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 26 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17 },
  caption: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 16 },
} as const;
