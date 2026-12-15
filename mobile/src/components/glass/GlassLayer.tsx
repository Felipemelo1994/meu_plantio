import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import type { BlurTargetRef } from './BlurTargets';

/**
 * Tons do vidro:
 * - `regular`: vidro neutro translúcido (cartões, campos, botões secundários)
 * - `clear`: ainda mais transparente (itens dentro de outro vidro)
 * - `smoke`: vidro escurecido
 * - `frost`: vidro fosco claro e translúcido, com o desfoque forte aparecendo (barra de abas)
 * - `strong`: quase opaco, para texto longo por cima de conteúdo (modais sem desfoque)
 * - `modal`: translúcido como a barra, mas um pouco mais denso (modais com desfoque real)
 * - `accent` / `danger`: vidro tingido de verde / vermelho, quase opaco (orbe da barra, selos)
 * - `field`: vidro fumê translúcido (campos das telas de entrada)
 * - `accentGlass` / `dangerGlass`: o mesmo tingido, mas translúcido, com o desfoque aparecendo (botões)
 */
export type GlassTone =
  'regular' | 'clear' | 'smoke' | 'frost' | 'strong' | 'modal' | 'accent' | 'danger' | 'field' | 'accentGlass' | 'dangerGlass';

const tones: Record<GlassTone, { fill: readonly [string, string]; sheen: number; rim: string; spec: number }> = {
  regular: { fill: ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.035)'], sheen: 0.12, rim: 'rgba(255,255,255,0.14)', spec: 0.6 },
  clear: { fill: ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.02)'], sheen: 0.1, rim: 'rgba(255,255,255,0.12)', spec: 0.5 },
  smoke: { fill: ['rgba(40,40,44,0.2)', 'rgba(28,28,31,0.14)'], sheen: 0.16, rim: 'rgba(255,255,255,0.18)', spec: 0.75 },
  frost: { fill: ['rgba(255,255,255,0.08)', 'rgba(210,255,228,0.04)'], sheen: 0.18, rim: 'rgba(255,255,255,0.22)', spec: 0.8 },
  strong: { fill: ['rgba(46,46,50,0.94)', 'rgba(22,22,24,0.96)'], sheen: 0.1, rim: 'rgba(255,255,255,0.14)', spec: 0.55 },
  modal: { fill: ['rgba(44,44,48,0.42)', 'rgba(26,26,29,0.34)'], sheen: 0.14, rim: 'rgba(255,255,255,0.18)', spec: 0.75 },
  accent: { fill: ['rgba(75,227,143,0.88)', 'rgba(2,107,53,0.92)'], sheen: 0.28, rim: 'rgba(190,255,215,0.45)', spec: 0.9 },
  danger: { fill: ['rgba(255,140,140,0.88)', 'rgba(184,50,50,0.92)'], sheen: 0.28, rim: 'rgba(255,210,210,0.45)', spec: 0.9 },
  // Campos das telas de entrada: vidro fumê translúcido, escuro o bastante para o texto branco ler bem
  field: { fill: ['rgba(10,14,12,0.42)', 'rgba(6,10,8,0.34)'], sheen: 0.09, rim: 'rgba(255,255,255,0.14)', spec: 0.55 },
  // Botões: vidro tingido translúcido, para o desfoque do fundo aparecer através da cor
  accentGlass: { fill: ['rgba(75,227,143,0.42)', 'rgba(20,140,75,0.5)'], sheen: 0.22, rim: 'rgba(170,255,205,0.42)', spec: 0.9 },
  dangerGlass: { fill: ['rgba(255,140,140,0.4)', 'rgba(200,60,60,0.5)'], sheen: 0.22, rim: 'rgba(255,205,205,0.42)', spec: 0.9 },
};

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
}

/**
 * Camadas do vidro Liquid Glass, para pôr atrás do conteúdo (preenche o pai, que define o tamanho e o raio):
 * desfoque opcional + preenchimento translúcido + brilho vertical (claro no alto e de leve na base, como a
 * refração da borda) + borda clara + filetes de luz especular no topo e na base, que somem nas pontas.
 */
export function GlassLayer({ radius: r, tone = 'regular', fill, rim, blur, blurTarget }: GlassLayerProps) {
  const t = tones[tone];
  const shape = { borderRadius: r, borderCurve: 'continuous' as const };
  const withBlur = !!blur && (Platform.OS === 'ios' || !!blurTarget);
  const inset = Math.max(r * 0.6, 14);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
      {withBlur ? (
        <BlurView
          intensity={blur}
          // Com alvo (Android), a tinta mais fina deixa o conteúdo desfocado aparecer; a cor vem do preenchimento
          tint={blurTarget ? 'systemUltraThinMaterialDark' : 'dark'}
          blurMethod={blurTarget ? 'dimezisBlurViewSdk31Plus' : undefined}
          blurTarget={blurTarget}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <LinearGradient colors={fill ?? t.fill} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={[
          `rgba(255,255,255,${t.sheen})`,
          `rgba(255,255,255,${t.sheen * 0.2})`,
          'rgba(255,255,255,0)',
          `rgba(255,255,255,${t.sheen * 0.4})`,
        ]}
        locations={[0, 0.4, 0.72, 1]}
        style={StyleSheet.absoluteFill}
      />
      {rim === false ? null : <View style={[StyleSheet.absoluteFill, shape, styles.rim, { borderColor: rim ?? t.rim }]} />}
      <LinearGradient
        colors={['rgba(255,255,255,0)', `rgba(255,255,255,${t.spec})`, 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.specTop, { left: inset, right: inset }]}
      />
      <LinearGradient
        colors={['rgba(255,255,255,0)', `rgba(255,255,255,${t.spec * 0.35})`, 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.specBottom, { left: inset * 1.3, right: inset * 1.3 }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  rim: { borderWidth: 1 },
  specTop: { position: 'absolute', top: 0, height: 1 },
  specBottom: { position: 'absolute', bottom: 0, height: 1 },
});
