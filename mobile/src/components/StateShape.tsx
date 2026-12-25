import Svg, { Path } from 'react-native-svg';
import { stateByUf } from '@/lib/brStates';
import { useColors } from '@/theme/ThemeProvider';

/** Contorno dos estados (UFs) de uma região, juntos na mesma escala, como no cartão de cada região. */
export function StateShape({ ufs, size = 52, color: colorProp }: { ufs: string[]; size?: number; color?: string }) {
  const colors = useColors();
  const color = colorProp ?? colors.accentInk;
  const states = ufs.map(stateByUf).filter((s) => !!s);
  if (!states.length) return null;
  const pts = states.flatMap((s) => s.rings.flat());
  const lons = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const w = (maxLon - minLon) * k;
  const h = maxLat - minLat;
  const pad = 3;
  const s = (size - pad * 2) / Math.max(w, h);
  const ox = pad + (size - pad * 2 - w * s) / 2;
  const oy = pad + (size - pad * 2 - h * s) / 2;
  const pathOf = (rings: [number, number][][]) =>
    rings
      .map(
        (r) =>
          r
            .map(([lon, lat], i) => `${i ? 'L' : 'M'}${(ox + (lon - minLon) * k * s).toFixed(1)},${(oy + (maxLat - lat) * s).toFixed(1)}`)
            .join('') + 'Z',
      )
      .join('');
  return (
    <Svg width={size} height={size} accessibilityLabel={states.map((st) => st.name).join(', ')}>
      {states.map((st) => (
        <Path key={st.uf} d={pathOf(st.rings)} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
      ))}
    </Svg>
  );
}
