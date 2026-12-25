import { useMemo } from 'react';
import { PixelRatio, Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassBlur, hasGlassBlur } from '../../../modules/glass-blur';
import type { BlurTargetRef } from './BlurTargets';
import { useColors } from '@/theme/ThemeProvider';

/**
 * Tons do vidro:
 * - `regular`: vidro neutro translúcido (cartões, campos, botões secundários)
 * - `clear`: ainda mais transparente (itens dentro de outro vidro)
 * - `smoke`: vidro escurecido
 * - `frost`: vidro fosco claro e translúcido, com o desfoque forte aparecendo (modais)
 * - `bar`: vidro fosco translúcido, com o desfoque forte aparecendo (barra de abas, como os modais do web)
 * - `strong`: quase opaco, para texto longo por cima de conteúdo (modais sem desfoque)
 * - `modal`: translúcido como a barra, mas um pouco mais denso (modais com desfoque real)
 * - `accent` / `danger`: vidro tingido de verde / vermelho, quase opaco (orbe da barra, selos)
 * - `field`: vidro fumê translúcido (campos das telas de entrada)
 * - `accentGlass` / `dangerGlass`: o mesmo tingido, mas translúcido, com o desfoque aparecendo (botões)
 */
export type GlassTone =
  | 'regular'
  | 'clear'
  | 'smoke'
  | 'frost'
  | 'bar'
  | 'strong'
  | 'modal'
  | 'accent'
  | 'danger'
  | 'field'
  | 'accentGlass'
  | 'dangerGlass';

type Tone = { fill: readonly [string, string]; rim: string };

const tones: Record<GlassTone, Tone> = {
  regular: { fill: ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.035)'], rim: 'rgba(255,255,255,0.14)' },
  clear: { fill: ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.02)'], rim: 'rgba(255,255,255,0.12)' },
  smoke: { fill: ['rgba(40,40,44,0.2)', 'rgba(28,28,31,0.14)'], rim: 'rgba(255,255,255,0.18)' },
  frost: { fill: ['rgba(255,255,255,0.08)', 'rgba(210,255,228,0.04)'], rim: 'rgba(255,255,255,0.22)' },
  // Barra de abas: vidro fosco grafite translúcido, como os modais do painel web (o desfoque aparece através dele)
  bar: { fill: ['rgba(26,31,28,0.2)', 'rgba(12,16,14,0.28)'], rim: 'rgba(255,255,255,0.14)' },
  strong: { fill: ['rgba(46,46,50,0.94)', 'rgba(22,22,24,0.96)'], rim: 'rgba(255,255,255,0.14)' },
  modal: { fill: ['rgba(44,44,48,0.42)', 'rgba(26,26,29,0.34)'], rim: 'rgba(255,255,255,0.18)' },
  accent: { fill: ['rgba(75,227,143,0.88)', 'rgba(2,107,53,0.92)'], rim: 'rgba(190,255,215,0.45)' },
  danger: { fill: ['rgba(255,140,140,0.88)', 'rgba(184,50,50,0.92)'], rim: 'rgba(255,210,210,0.45)' },
  // Campos das telas de entrada: vidro fumê translúcido, escuro o bastante para o texto branco ler bem
  field: { fill: ['rgba(10,14,12,0.42)', 'rgba(6,10,8,0.34)'], rim: 'rgba(255,255,255,0.14)' },
  // Botões: vidro tingido translúcido, para o desfoque do fundo aparecer através da cor
  accentGlass: { fill: ['rgba(75,227,143,0.42)', 'rgba(20,140,75,0.5)'], rim: 'rgba(170,255,205,0.42)' },
  dangerGlass: { fill: ['rgba(255,140,140,0.4)', 'rgba(200,60,60,0.5)'], rim: 'rgba(255,205,205,0.42)' },
};

/**
 * Tema claro: vidro branco leitoso com borda grafite bem fina. Os tons tingidos (verde e vermelho) são os mesmos;
 * os reflexos brancos continuam, mas quase somem sobre o branco.
 */
const INK_RIM = 'rgba(16,24,20,0.09)';
const lightTones: Record<GlassTone, Tone> = {
  ...tones,
  regular: { fill: ['rgba(255,255,255,0.82)', 'rgba(255,255,255,0.64)'], rim: INK_RIM },
  clear: { fill: ['rgba(16,24,20,0.035)', 'rgba(16,24,20,0.02)'], rim: 'rgba(16,24,20,0.07)' },
  smoke: { fill: ['rgba(255,255,255,0.6)', 'rgba(255,255,255,0.45)'], rim: 'rgba(16,24,20,0.1)' },
  frost: { fill: ['rgba(255,255,255,0.74)', 'rgba(240,250,244,0.62)'], rim: 'rgba(16,24,20,0.1)' },
  bar: { fill: ['rgba(255,255,255,0.08)', 'rgba(246,249,246,0.14)'], rim: 'rgba(16,24,20,0.1)' },
  strong: { fill: ['rgba(255,255,255,0.97)', 'rgba(248,250,247,0.98)'], rim: INK_RIM },
  modal: { fill: ['rgba(255,255,255,0.82)', 'rgba(248,250,247,0.74)'], rim: 'rgba(16,24,20,0.1)' },
  field: { fill: ['rgba(255,255,255,0.72)', 'rgba(255,255,255,0.58)'], rim: 'rgba(16,24,20,0.12)' },
};

/** A tinta do desfoque com alvo (a mesma do expo-blur na intensidade dada). */
export function targetBlurTint(dark: boolean, intensity: number) {
  const a = intensity / 100;
  return dark ? `rgba(37,37,37,${a * 0.55})` : `rgba(249,249,249,${a * 0.78})`;
}

/**
 * Desfoque do Android com alvo. Usa o desfoque leve do app (só a área do vidro, em resolução reduzida) quando ele
 * existe; senão, o do expo-blur. O raio e a tinta reproduzem os do expo-blur (raio em px = intensidade / redução × 4;
 * tinta `systemUltraThinMaterial` com opacidade proporcional à intensidade), para o vidro ficar igual nos dois.
 */
export function TargetBlur({
  target,
  intensity,
  reduction = 4,
  saturation = 1,
  tint = true,
}: {
  target: BlurTargetRef;
  intensity: number;
  reduction?: number;
  /** Cores desfocadas mais vivas (acima de 1), como o vidro do iOS. Só no desfoque leve do app. */
  saturation?: number;
  /** `false`: sem a tinta por cima (quem usa já pôs a tinta no próprio preenchimento, ver `targetBlurTint`). */
  tint?: boolean;
}) {
  const { scheme } = useColors();
  const dark = scheme === 'dark';
  if (hasGlassBlur) {
    return (
      <GlassBlur
        target={target}
        radius={((intensity / reduction) * 4) / PixelRatio.get()}
        saturation={saturation}
        overlayColor={tint ? targetBlurTint(dark, intensity) : undefined}
      />
    );
  }
  return (
    <BlurView
      intensity={intensity}
      tint={dark ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'}
      blurMethod="dimezisBlurViewSdk31Plus"
      blurTarget={target}
      blurReductionFactor={reduction}
      style={StyleSheet.absoluteFill}
    />
  );
}

export interface GlassLayerProps {
  radius: number;
  tone?: GlassTone;
  /** Substitui o preenchimento do tom (ex.: vidro tingido com a cor de um status). */
  fill?: readonly [string, string];
  /** Cor da borda; `false` remove a borda (quando o pai anima a própria borda). */
  rim?: string | false;
  /** Desfoque real. No Android só existe com um alvo (`blurTarget`); no iOS funciona sempre. */
  blur?: number;
  blurTarget?: BlurTargetRef;
  /**
   * No Android, a intensidade também define a opacidade da cor do desfoque, e o raio é `blur / blurReduction`.
   * Um valor menor que o padrão (4) dá desfoque forte com pouca cor por cima (vidro mais transparente).
   */
  blurReduction?: number;
  /** Saturação das cores desfocadas (ver `TargetBlur`). */
  blurSaturation?: number;
}

/**
 * Camadas do vidro, para pôr atrás do conteúdo (preenche o pai, que define o tamanho e o raio): desfoque opcional
 * + preenchimento translúcido + borda fina. Vidro liso, sem brilhos nem filetes de luz nas bordas.
 */
export function GlassLayer({ radius: r, tone = 'regular', fill, rim, blur, blurTarget, blurReduction, blurSaturation }: GlassLayerProps) {
  const { scheme } = useColors();
  const dark = scheme === 'dark';
  const t = (dark ? tones : lightTones)[tone];
  const shape = { borderRadius: r, borderCurve: 'continuous' as const };
  const withBlur = !!blur && (Platform.OS === 'ios' || !!blurTarget);
  // Com o desfoque leve do app, a tinta dele entra no degradê (uma camada a menos sobre a área toda)
  const tintInFill = withBlur && !!blurTarget && hasGlassBlur;
  const fillColors = fill ?? t.fill;
  const under = tintInFill && blur ? targetBlurTint(dark, blur) : null;
  // Tinta + preenchimento num degradê só: cada camada a mais pinta a área inteira de novo, e num painel de tela
  // cheia isso pesa na GPU
  const merged = useMemo(() => (under ? mergeGlass(fillColors, under) : null), [fillColors, under]);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
      {withBlur ? (
        // Com alvo (Android), a tinta mais fina deixa o conteúdo desfocado aparecer; a cor vem do preenchimento
        blurTarget ? (
          <TargetBlur
            target={blurTarget}
            intensity={blur}
            reduction={blurReduction}
            saturation={blurSaturation}
            tint={!(tintInFill && merged)}
          />
        ) : (
          <BlurView intensity={blur} tint={scheme} style={StyleSheet.absoluteFill} />
        )
      ) : null}
      <LinearGradient
        colors={merged ?? fillColors}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {rim === false ? null : <View style={[StyleSheet.absoluteFill, shape, styles.rim, { borderColor: rim ?? t.rim }]} />}
    </View>
  );
}

type Rgba = [number, number, number, number];

/** Lê `rgba()`, `rgb()` e `#rgb` / `#rrggbb` / `#rrggbbaa`; outra coisa: `null`. */
function parseColor(c: string): Rgba | null {
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c.trim());
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c.trim());
  if (!h) return null;
  const x = h[1].length === 3 ? h[1].replace(/./g, (d) => d + d) : h[1];
  return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16), x.length === 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1];
}

/** `top` desenhada sobre `bottom` (as duas translúcidas), como uma cor só. */
function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3] + bottom[3] * (1 - top[3]);
  if (a <= 0) return [0, 0, 0, 0];
  const ch = (i: number) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a;
  return [ch(0), ch(1), ch(2), a];
}

const css = ([r, g, b, a]: Rgba) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${Math.round(a * 1000) / 1000})`;

/** O preenchimento composto sobre a tinta do desfoque: as duas cores do degradê já com a tinta por baixo. */
function mergeGlass(fill: readonly [string, string], tint: string): [string, string] | null {
  const f0 = parseColor(fill[0]);
  const f1 = parseColor(fill[1]);
  const base = parseColor(tint);
  if (!f0 || !f1 || !base) return null;
  return [css(over(f0, base)), css(over(f1, base))];
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  rim: { borderWidth: 1 },
});
