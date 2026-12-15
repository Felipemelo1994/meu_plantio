import { useId } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, Mask, Path, Rect } from 'react-native-svg';

/** Mesma folha do logo (LeafStamp), estampada na frente do saco. */
const LEAF = 'M12 1.4C17.6 3.1 21.4 7.3 21.4 12.5C21.4 17.7 17.3 21.5 12 22.1C6.7 21.5 2.6 17.7 2.6 12.5C2.6 7.3 6.4 3.1 12 1.4Z';
const VEINS = [
  'M12 3.2V21',
  'M12 9Q8.6 8.4 6.2 6.2',
  'M12 13.4Q8 12.8 4.4 10.2',
  'M12 17.6Q8.4 17 5 14.9',
  'M12 9Q15.4 8.4 17.8 6.2',
  'M12 13.4Q16 12.8 19.6 10.2',
  'M12 17.6Q15.6 17 19 14.9',
];

/** Adubo saindo pela boca do saco, a borda dobrada e o corpo do saco (mais largo embaixo), numa caixa de 24×24. */
const SOIL = 'M6.6 6.4C6.2 4.6 7.6 3.4 9 3.9C9.5 2.4 11.4 1.7 12.6 2.8C13.9 1.9 15.8 2.6 15.9 4.2C17.3 4 18.2 5.2 17.6 6.4Z';
const BODY = 'M6.3 9.3H17.7Q18.3 9.3 18.4 9.9L19.6 20.8Q19.7 21.9 18.6 21.9H5.4Q4.3 21.9 4.4 20.8L5.6 9.9Q5.7 9.3 6.3 9.3Z';

/** Falhas de tinta do carimbo. */
const SPECKS: readonly [number, number, number][] = [
  [6.7, 11.4, 0.3],
  [17.3, 11.6, 0.28],
  [8.1, 19.6, 0.32],
  [15.9, 19.9, 0.26],
  [6.6, 16.4, 0.22],
  [17.6, 16.8, 0.24],
  [9.8, 7.1, 0.22],
  [14.6, 7.3, 0.2],
  [11.2, 4.6, 0.22],
  [14.4, 4.1, 0.18],
];

/**
 * Ícone de adubar: saco de adubo com a folha do logo na frente, no mesmo estilo de carimbo da `LeafStamp`
 * (uma cor só, com recortes e falhas de tinta). A cor vem de `color`, como num ícone comum.
 */
export function FertilizerStamp({ size, color, style }: { size: number; color: string; style?: StyleProp<ViewStyle> }) {
  const id = 'fert' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const textured = size >= 16;
  const vein = size >= 40 ? 1.5 : 1.9;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <Defs>
        <Mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={24} height={24}>
          <Rect x={0} y={0} width={24} height={24} fill="#000" />
          <Path d={SOIL} fill="#fff" />
          {/* Contornos em preto separam a borda do adubo e do corpo */}
          <Rect x={4.9} y={5.7} width={14.2} height={3.1} rx={1.2} fill="#fff" stroke="#000" strokeWidth={0.9} />
          <Path d={BODY} fill="#fff" stroke="#000" strokeWidth={0.9} />
          {/* Folha recortada na frente, com as nervuras na cor do ícone */}
          <G transform="translate(12 15.6) rotate(-8) scale(0.5) translate(-12 -11.75)">
            <Path d={LEAF} fill="#000" />
            <G stroke="#fff" strokeWidth={vein} strokeLinecap="round" fill="none">
              {VEINS.map((d) => (
                <Path key={d} d={d} />
              ))}
            </G>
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
      <Rect x={0} y={0} width={24} height={24} fill={color} mask={`url(#${id})`} />
    </Svg>
  );
}
