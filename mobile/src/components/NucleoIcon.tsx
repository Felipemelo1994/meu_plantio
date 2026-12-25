import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

/*
 * Núcleo: a fachada da igreja, com três arcos. O do meio é o mais alto e tem o sol; o da esquerda tem a estrela e o
 * da direita, a lua. Em linha, no mesmo peso dos Unicons, numa caixa de 24×24 (o mesmo desenho da web).
 */
const ARCHES = 'M7.6 21V7.4a4.4 4.4 0 0 1 8.8 0V21M1.2 21v-6.8a3.2 3.2 0 0 1 6.4 0M16.4 14.2a3.2 3.2 0 0 1 6.4 0V21M.9 21h22.2';
const SUN_RAYS =
  'M14.15 7.7L14.85 7.7M13.52 9.22L14.02 9.72M12 9.85L12 10.55M10.48 9.22L9.98 9.72M9.85 7.7L9.15 7.7M10.48 6.18L9.98 5.68M12 5.55L12 4.85M13.52 6.18L14.02 5.68';
const STAR = 'M4.4 13.35L4.88 14.64L6.25 14.7L5.18 15.55L5.55 16.88L4.4 16.12L3.25 16.88L3.62 15.55L2.55 14.7L3.92 14.64Z';
const MOON = 'M21.3 15.74A1.85 1.85 0 1 1 19.52 13.45A1.45 1.45 0 0 0 21.3 15.74Z';

/** Ícone dos núcleos: três arcos, com a estrela, o sol e a lua. A cor vem de `color`, como num ícone comum. */
export function NucleoIcon({ size, color, style }: { size: number; color: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <G fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
        <Path d={ARCHES} />
        <Path d={SUN_RAYS} strokeWidth={1.15} />
      </G>
      <G fill={color}>
        <Circle cx={12} cy={7.7} r={1.45} />
        <Path d={STAR} />
        <Path d={MOON} />
      </G>
    </Svg>
  );
}
