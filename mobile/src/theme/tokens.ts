/**
 * Design tokens.
 * Dois temas: o escuro (fundo preto, vidro escuro e brilho verde) e o claro (fundo gelo, vidro branco e grafite),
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

/**
 * No tema claro, as cores vivas pensadas para o fundo escuro (verde-claro, sálvia, menta, laranja, vermelho-claro)
 * somem sobre o vidro branco. Cada uma tem aqui uma versão mais fechada, com contraste de pelo menos 3:1 sobre branco
 * (ícones) e perto de 4,5:1 nas que viram texto.
 */
const DEEP_ON_LIGHT: Record<string, string> = {
  '#4BE38F': '#0B8A47', // accentBright
  '#3DDC84': '#0B8A47', // greenLight
  '#23A763': '#14834A', // accent / green
  '#94BF9D': '#3D7A4A', // sage
  '#C6F1CF': '#5E9A6E', // mint
  '#E6FFBE': '#5E7F14', // lime
  '#EFA000': '#A86700', // warning
  '#F5B83D': '#A86700',
  '#FF6F6F': '#CC3333', // danger
  '#6FE3D8': '#0E7F76',
  '#9BCF45': '#567F16',
  '#7CC04B': '#4A8222',
};

/** Transparência de 0 a 1 (as cores abaixo recebem a opacidade que cada uso pede). */
type Alpha = number;

const dark = {
  scheme: 'dark' as 'dark' | 'light',
  background: '#000000',
  backgroundAccent: ['#000000', '#000000', '#000000'] as readonly [string, string, string],
  /** Brilho de cor no topo das telas. */
  glow: ['rgba(14,120,66,0.95)', 'rgba(6,70,40,0.55)', 'rgba(0,0,0,0)'] as readonly [string, string, string],
  text: '#FFFFFF',
  textSecondary: '#C7C7CC',
  textMuted: '#8E8E93',
  /** Placeholder dos campos: claro o bastante para ler sobre o vidro escuro, mas abaixo do texto digitado. */
  placeholder: '#A3ABA6',
  border: 'rgba(255,255,255,0.10)',
  hairline: 'rgba(255,255,255,0.08)',
  /** Cartões: gradiente diagonal cinza-escuro sobre preto. */
  surface: ['rgba(58,58,62,0.78)', 'rgba(26,26,28,0.86)', 'rgba(18,18,20,0.92)'] as readonly [string, string, string],
  surfaceSolid: '#151517',
  surfaceRaised: '#1E1E21',
  glassTint: 'rgba(28,28,31,0.72)',
  glassTintStrong: 'rgba(22,22,24,0.94)',
  glassHighlight: ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0)'] as readonly [string, string],
  scrim: 'rgba(0,0,0,0.62)',
  /** Véu dos modais quando a tela de trás também está desfocada: mais leve, o desfoque já separa o modal. */
  scrimSoft: 'rgba(0,0,0,0.26)',
  /** Cartões sobre o vidro (folhas, painéis e modais): uma placa translúcida, sem desfoque próprio. */
  pane: 'rgba(255,255,255,0.06)',
  paneRim: 'rgba(255,255,255,0.12)',
  shadow: '#000000',
  /** Verde para texto e ícones: o vivo no escuro, um mais fechado no claro (contraste sobre branco). */
  accentInk: '#4BE38F',
  /** Fundo da folha da tela principal (topo e base do degradê). */
  sheet: ['#0E2016', '#0E2016', '#070F0A', '#050A07'] as readonly [string, string, string, string],
  /** Botões e pílulas sobre o mapa (vidro escuro esverdeado). */
  control: ['rgba(10,22,15,0.86)', 'rgba(6,14,9,0.92)'] as readonly [string, string],
  /** Fundo sólido dos cartões da folha e dos anéis em volta de avatares e marcadores. */
  base: '#0B1A11',
  /** Chão do mapa (aparece enquanto ele carrega). */
  mapLand: '#0d1a13',
  /** Texto sobre o verde dos botões principais (branco nos dois temas). */
  onAccent: '#FFFFFF',
  /** Tinta do texto e dos traços na cor do tema: branco no escuro, grafite no claro. */
  ink: (a: Alpha) => `rgba(255,255,255,${a})`,
  /** Véu na cor do fundo: escuro no tema escuro, branco no claro (pílulas e degradês sobre o mapa). */
  veil: (a: Alpha) => `rgba(5,10,7,${a})`,
  /** Sombra de texto sobre o mapa (só no escuro). */
  textShadow: 'rgba(0,0,0,0.9)',
  /**
   * Cor viva fixa (de `brand` ou de uma lista) pronta para ícone ou texto neste tema: no escuro, ela mesma; no
   * claro, a versão mais fechada, para não sumir sobre o branco.
   */
  vivid: (color: string) => color,
};

export type Palette = typeof dark;

/** No claro, a tinta fica mais densa nos textos (abaixo de 30% ela é traço ou fundo e fica como está). */
const lightInk = (a: Alpha) => (a < 0.3 ? a : Math.min(1, 0.22 + a * 0.82));

const light: Palette = {
  scheme: 'light',
  background: '#F2F4F1',
  backgroundAccent: ['#F2F4F1', '#F2F4F1', '#F2F4F1'],
  glow: ['rgba(61,203,127,0.34)', 'rgba(35,167,99,0.12)', 'rgba(242,244,241,0)'],
  text: '#151917',
  textSecondary: '#3C4440',
  textMuted: '#69716C',
  placeholder: '#8A928D',
  border: 'rgba(16,24,20,0.10)',
  hairline: 'rgba(16,24,20,0.08)',
  surface: ['rgba(255,255,255,0.97)', 'rgba(250,251,249,0.95)', 'rgba(244,247,243,0.95)'],
  surfaceSolid: '#FFFFFF',
  surfaceRaised: '#F7F9F6',
  glassTint: 'rgba(255,255,255,0.78)',
  glassTintStrong: 'rgba(255,255,255,0.96)',
  glassHighlight: ['rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'],
  scrim: 'rgba(18,30,22,0.34)',
  scrimSoft: 'rgba(18,30,22,0.08)',
  // Branco leitoso sobre o vidro claro (um cinza por cima do vidro deixava os cartões com cara de sujos)
  pane: 'rgba(255,255,255,0.5)',
  paneRim: 'rgba(16,24,20,0.08)',
  shadow: '#1E3A28',
  accentInk: '#078A45',
  sheet: ['#FFFFFF', '#FFFFFF', '#F7F9F6', '#F2F4F1'],
  control: ['rgba(255,255,255,0.92)', 'rgba(248,250,247,0.96)'],
  base: '#FFFFFF',
  mapLand: '#f0f3e4',
  onAccent: '#FFFFFF',
  ink: (a) => `rgba(21,25,23,${lightInk(a)})`,
  // Um pouco mais forte que o pedido (o branco aparece menos que o escuro), mas transparente de verdade em 0: um
  // degradê que termina em `veil(0)` não deixa linha onde acaba
  veil: (a) => `rgba(255,255,255,${Math.min(1, a * 1.1)})`,
  textShadow: 'rgba(255,255,255,0)',
  vivid: (color) => DEEP_ON_LIGHT[color.toUpperCase()] ?? color,
};

export const palette = { light, dark } as const;

/**
 * Curva das sombras que somem (scrim): a opacidade cai rápido no começo e bem devagar no fim. Um degradê reto de
 * duas cores deixa uma "linha" visível onde termina; com esta curva a sombra se desfaz sem borda.
 */
const SCRIM_CURVE: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.19, 0.738],
  [0.34, 0.541],
  [0.47, 0.382],
  [0.565, 0.278],
  [0.65, 0.194],
  [0.73, 0.126],
  [0.802, 0.075],
  [0.861, 0.042],
  [0.91, 0.021],
  [0.952, 0.008],
  [0.982, 0.002],
  [1, 0],
];

/** Cores e posições de um `LinearGradient`. */
export interface GradientStops {
  colors: [string, string, ...string[]];
  locations: [number, number, ...number[]];
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Degradê que some de `color(from)` (no início) até transparente (no fim), na curva suave. Com `solid` (0 a 1),
 * fica sólido até essa fração e só depois começa a sumir. `color` é `colors.veil`, `colors.ink` ou parecida.
 */
export function fadeOut(color: (a: Alpha) => string, from: number, solid = 0): GradientStops {
  const points = SCRIM_CURVE.map(([p, v]) => [solid + p * (1 - solid), from * v] as const);
  const all = solid > 0 ? [[0, from] as const, ...points] : points;
  return {
    colors: all.map(([, a]) => color(round3(a))) as GradientStops['colors'],
    locations: all.map(([p]) => round3(p)) as GradientStops['locations'],
  };
}

/** O mesmo degradê ao contrário: transparente no início até `color(to)` no fim (sólido a partir de `1 - solid`). */
export function fadeIn(color: (a: Alpha) => string, to: number, solid = 0): GradientStops {
  const out = fadeOut(color, to, solid);
  return {
    colors: [...out.colors].reverse() as GradientStops['colors'],
    locations: out.locations.map((l) => round3(1 - l)).reverse() as GradientStops['locations'],
  };
}

export type ColorScheme = keyof typeof palette;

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
