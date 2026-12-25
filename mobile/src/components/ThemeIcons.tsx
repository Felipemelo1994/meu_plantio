import Svg, { Circle, Path } from 'react-native-svg';

/*
 * Sol e lua dos temas, em linha (24×24). O sol é um círculo com dez raios em "V" apontando para fora; a lua é um
 * crescente contornado, com as pontas para cima e para a direita. O mesmo desenho está na web (lib/icons.tsx).
 */
const SUN_RAYS = Array.from({ length: 10 }, (_, k) => {
  const a = ((-90 + 36 * k) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const base = 8.6;
  const apex = 11;
  const half = 1.15;
  const bx = 12 + base * cos;
  const by = 12 + base * sin;
  const f = (n: number) => n.toFixed(2);
  return `M${f(bx - half * sin)} ${f(by + half * cos)}L${f(12 + apex * cos)} ${f(12 + apex * sin)}L${f(bx + half * sin)} ${f(by - half * cos)}`;
}).join('');

export const MOON_PATH = 'M14.2 4.7A8 8 0 1 0 20 12.5A5.7 5.7 0 1 1 14.2 4.7Z';

export function SunIcon({ size, color, strokeWidth = 1.5 }: { size: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={12} r={6.5} />
      <Path d={SUN_RAYS} strokeWidth={strokeWidth * 0.75} />
    </Svg>
  );
}

export function MoonIcon({ size, color, strokeWidth = 1.5 }: { size: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d={MOON_PATH} />
    </Svg>
  );
}
