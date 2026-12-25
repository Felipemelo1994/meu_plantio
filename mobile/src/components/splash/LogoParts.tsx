import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, G, Image as SvgImage, Mask, Path, Rect } from 'react-native-svg';
import { ART, BRUSH, BRUSH_LENGTH, LEAVES, SPIRAL_CENTER, type BrushSegment, type LeafArt } from './logoArt';

/*
 * As peças do logo que se desenha sozinho, usadas pela abertura do app (AppSplash) e pelo puxar para atualizar
 * (LogoBloom). O corpo do logo aparece por baixo de um pincel que percorre a faixa verde da espiral do miolo para
 * fora (uma máscara sobre logo-body.png); as folhas brotam em volta.
 */

const logoBody = require('../../../assets/images/logo-body.png');

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Folga no tracejado: o trecho começa invisível de verdade, sem a ponta redonda aparecer antes da hora. */
const DASH_PAD = 2;

function clamp01(x: number) {
  'worklet';
  return Math.min(1, Math.max(0, x));
}
function easeOutBack(x: number) {
  'worklet';
  const c1 = 1.6;
  return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** Um trecho do pincel: mostra a parte do caminho que o pincel já percorreu nele. */
function Stroke({ reach, seg, color = '#fff' }: { reach: SharedValue<number>; seg: BrushSegment; color?: string }) {
  const { len, start } = seg;
  const props = useAnimatedProps(() => {
    const shown = Math.min(len, Math.max(0, reach.value - start));
    // Sem nada percorrido, o trecho some de vez (a ponta redonda apareceria no começo dele)
    return { strokeDashoffset: len + DASH_PAD - shown, opacity: shown > 0 ? 1 : 0 };
  });
  return (
    <AnimatedPath
      d={seg.d}
      fill="none"
      stroke={color}
      strokeWidth={seg.w}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[len + DASH_PAD, len + DASH_PAD]}
      strokeDashoffset={len + DASH_PAD}
      opacity={0}
      animatedProps={props}
    />
  );
}

/**
 * O corpo do logo revelado pelo pincel, ocupando o pai (que deve ter `size` de lado). `reach` é quanto do caminho
 * o pincel já percorreu (px da arte, de 0 a BRUSH_LENGTH); `fill` (0 a 1) completa os poucos pixels que o pincel
 * não alcança, no fim. Com `color`, o corpo sai numa cor só (só o formato da imagem é usado).
 */
export function LogoBrush({
  size,
  reach,
  fill,
  color,
  onLoad,
}: {
  size: number;
  reach: SharedValue<number>;
  fill: SharedValue<number>;
  color?: string;
  onLoad?: () => void;
}) {
  const fillProps = useAnimatedProps(() => ({ opacity: fill.value }));
  if (color) {
    // Numa cor só: o pincel pinta na cor, e o formato do corpo (a transparência da imagem) recorta a pintura
    return (
      <Svg width={size} height={size} viewBox={`0 0 ${ART} ${ART}`} style={StyleSheet.absoluteFill}>
        <Defs>
          <Mask id="body" maskType="alpha" maskUnits="userSpaceOnUse" x={0} y={0} width={ART} height={ART}>
            <SvgImage href={logoBody} width={ART} height={ART} onLoad={onLoad} />
          </Mask>
        </Defs>
        <G mask="url(#body)">
          {BRUSH.map((seg) => (
            <Stroke key={seg.start} reach={reach} seg={seg} color={color} />
          ))}
          <AnimatedRect width={ART} height={ART} fill={color} opacity={0} animatedProps={fillProps} />
        </G>
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${ART} ${ART}`} style={StyleSheet.absoluteFill}>
      <Defs>
        {/* O pincel: o que ele já pintou mostra a imagem do logo */}
        <Mask id="brush" maskUnits="userSpaceOnUse" x={0} y={0} width={ART} height={ART}>
          {BRUSH.map((seg) => (
            <Stroke key={seg.start} reach={reach} seg={seg} />
          ))}
          <AnimatedRect width={ART} height={ART} fill="#fff" opacity={0} animatedProps={fillProps} />
        </Mask>
      </Defs>
      <SvgImage href={logoBody} width={ART} height={ART} mask="url(#brush)" onLoad={onLoad} />
    </Svg>
  );
}

/**
 * Uma folha do logo, num pai com `size` de lado. Ela brota enquanto `clock` passa de `from` a `from + duration`:
 * cresce passando um pouco do tamanho, vindo de perto do centro e girando. Com `clock` voltando, ela se recolhe.
 */
export function LogoLeaf({
  leaf,
  size,
  clock,
  from,
  duration,
  tint,
}: {
  leaf: LeafArt;
  size: number;
  clock: SharedValue<number>;
  from: number;
  duration: number;
  /** Pinta a folha numa cor só. */
  tint?: string;
}) {
  const u = size / ART;
  const fromX = (SPIRAL_CENTER.x - (leaf.x + leaf.w / 2)) * 0.3 * u;
  const fromY = (SPIRAL_CENTER.y - (leaf.y + leaf.h / 2)) * 0.3 * u;
  const style = useAnimatedStyle(() => {
    const p = clamp01((clock.value - from) / duration);
    const e = easeOutBack(p);
    return {
      opacity: Math.min(1, p / 0.3),
      transform: [
        { translateX: fromX * (1 - e) },
        { translateY: fromY * (1 - e) },
        { rotate: `${-28 * (1 - e)}deg` },
        { scale: Math.max(0.001, e) },
      ],
    };
  });
  return (
    <Animated.Image
      source={leaf.source}
      fadeDuration={0}
      style={[{ position: 'absolute', left: leaf.x * u, top: leaf.y * u, width: leaf.w * u, height: leaf.h * u, tintColor: tint }, style]}
    />
  );
}

/** Parte do puxão em que o pincel desenha o corpo; no resto, as últimas folhas terminam de brotar. */
const BLOOM_DRAW = 0.85;

/**
 * O logo que se forma conforme `progress` vai de 0 a 1: o pincel desenha do miolo para fora e cada folha brota
 * quando ele passa por ela (como na abertura do app). Voltando, ele se desfaz pelo mesmo caminho. Com `color`, sai
 * todo numa cor só (como o logo de carregamento do app).
 */
export function LogoBloom({ progress, size, color }: { progress: SharedValue<number>; size: number; color?: string }) {
  const reach = useDerivedValue(() => clamp01(progress.value / BLOOM_DRAW) * BRUSH_LENGTH);
  const fill = useDerivedValue(() => clamp01((progress.value - BLOOM_DRAW) / 0.05));
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      <LogoBrush size={size} reach={reach} fill={fill} color={color} />
      {LEAVES.map((leaf) => (
        <LogoLeaf
          key={leaf.x}
          leaf={leaf}
          size={size}
          clock={progress}
          from={BLOOM_DRAW * leaf.at}
          duration={1 - BLOOM_DRAW}
          tint={color}
        />
      ))}
    </View>
  );
}
