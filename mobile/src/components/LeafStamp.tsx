import { useId } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, Mask, Path, Rect } from 'react-native-svg';

/** Contorno da folha (larga, com a ponta para cima), numa caixa de 24×24. */
const LEAF = 'M12 1.4C17.6 3.1 21.4 7.3 21.4 12.5C21.4 17.7 17.3 21.5 12 22.1C6.7 21.5 2.6 17.7 2.6 12.5C2.6 7.3 6.4 3.1 12 1.4Z';

/** Nervuras: a central e as curvas que sobem até a borda, dos dois lados (recortadas da folha). */
const VEINS = [
  'M12 3.2V23',
  'M12 8.6Q8.2 8 5.4 5.6',
  'M12 12.7Q7.6 12 3.7 9.3',
  'M12 16.9Q7.7 16.3 3.6 13.9',
  'M12 20.7Q8.6 20.3 5.6 18.3',
  'M12 8.6Q15.8 8 18.6 5.6',
  'M12 12.7Q16.4 12 20.3 9.3',
  'M12 16.9Q16.3 16.3 20.4 13.9',
  'M12 20.7Q15.4 20.3 18.4 18.3',
];

/** Falhas de tinta do carimbo: pontinhos sem tinta espalhados pela folha. */
const SPECKS: readonly [number, number, number][] = [
  [7.2, 6.4, 0.32],
  [9.6, 10.3, 0.26],
  [6.1, 14.8, 0.34],
  [8.8, 18.4, 0.28],
  [4.6, 11.6, 0.22],
  [10.4, 5.4, 0.22],
  [15.6, 6.9, 0.3],
  [17.9, 10.9, 0.24],
  [14.3, 14.6, 0.34],
  [18.6, 15.9, 0.26],
  [15.1, 19.3, 0.3],
  [13.7, 10.4, 0.2],
  [10.6, 14.2, 0.2],
  [16.8, 12.8, 0.18],
  [7.9, 12.5, 0.18],
  [5.4, 8.1, 0.2],
  [19.4, 12.1, 0.2],
  [11.1, 20.9, 0.22],
];

/**
 * Folha do logo do Meu Plantio com textura de carimbo gasto: nervuras recortadas e falhas de tinta.
 * Substitui os ícones de folha do app; a cor vem de `color`, como num ícone comum.
 */
export function LeafStamp({ size, color, style }: { size: number; color: string; style?: StyleProp<ViewStyle> }) {
  const id = 'leaf' + useId().replace(/[^a-zA-Z0-9]/g, '');
  // Em tamanhos muito pequenos as falhas de tinta só sujariam o desenho
  const textured = size >= 16;
  // Nervuras um pouco mais finas quando o ícone é grande, para não pesar
  const vein = size >= 40 ? 0.95 : 1.15;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <Defs>
        <Mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={24} height={24}>
          <Rect x={0} y={0} width={24} height={24} fill="#000" />
          <Path d={LEAF} fill="#fff" />
          <G stroke="#000" strokeWidth={vein} strokeLinecap="round" fill="none">
            {VEINS.map((d) => (
              <Path key={d} d={d} />
            ))}
          </G>
          {textured ? (
            <G fill="#000">
              {SPECKS.map(([cx, cy, r]) => (
                <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
              ))}
            </G>
          ) : null}
        </Mask>
      </Defs>
      <Rect x={0} y={0} width={24} height={24} fill={color} mask={`url(#${id})`} transform="rotate(-8 12 12)" />
    </Svg>
  );
}
