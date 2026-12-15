/**
 * Design tokens.
 * Visual escuro com vidro e brilho (fundo preto, cartões translúcidos com borda fina e destaque em verde),
 * mantendo os verdes da marca e as cores de status de adubamento do Figma.
 */
export const brand = {
  green: '#23A763',
  greenDark: '#026B35',
  greenLight: '#3DDC84',
  sage: '#94BF9D',
  sageDark: '#3D7E4A',
  mint: '#C6F1CF',
  lime: '#E6FFBE',
  warning: '#EFA000',
  danger: '#FF6F6F',
  /** Destaque principal (botões, navbar, glow). */
  accent: '#23A763',
  accentDeep: '#026B35',
  accentBright: '#4BE38F',
  accentGlow: 'rgba(35,167,99,0.55)',
} as const;

const dark = {
  background: '#000000',
  backgroundAccent: ['#000000', '#000000', '#000000'] as const,
  /** Brilho de cor no topo das telas. */
  glow: ['rgba(14,120,66,0.95)', 'rgba(6,70,40,0.55)', 'rgba(0,0,0,0)'] as const,
  text: '#FFFFFF',
  textSecondary: '#C7C7CC',
  textMuted: '#8E8E93',
  /** Placeholder dos campos: claro o bastante para ler sobre o vidro escuro, mas abaixo do texto digitado. */
  placeholder: '#A3ABA6',
  border: 'rgba(255,255,255,0.10)',
  hairline: 'rgba(255,255,255,0.08)',
  /** Cartões: gradiente diagonal cinza-escuro sobre preto. */
  surface: ['rgba(58,58,62,0.78)', 'rgba(26,26,28,0.86)', 'rgba(18,18,20,0.92)'] as const,
  surfaceSolid: '#151517',
  surfaceRaised: '#1E1E21',
  glassTint: 'rgba(28,28,31,0.72)',
  glassTintStrong: 'rgba(22,22,24,0.94)',
  glassHighlight: ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0)'] as const,
  scrim: 'rgba(0,0,0,0.62)',
  shadow: '#000000',
};

/** O app é só escuro; `light` aponta para a mesma paleta para manter o tipo `Palette` estável. */
export const palette = { light: dark, dark } as const;

export type ColorScheme = keyof typeof palette;
export type Palette = typeof dark;

export const radius = { sm: 10, md: 16, lg: 22, xl: 30, pill: 999 } as const;
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const fonts = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  /** Letras de carimbo, com textura gasta (só para o nome MeuPlantio no login). */
  stamp: 'RubikDirt_400Regular',
} as const;

export const type = {
  display: { fontFamily: fonts.semibold, fontSize: 44, lineHeight: 52, letterSpacing: -0.5 },
  title: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 26 },
  heading: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17 },
  caption: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 16 },
} as const;

/** Curvas e molas compartilhadas pelas animações. */
export const motion = {
  spring: { damping: 18, stiffness: 220, mass: 0.9 },
  springSoft: { damping: 22, stiffness: 160, mass: 1 },
  press: { damping: 15, stiffness: 380, mass: 0.6 },
  stagger: 45,
} as const;
