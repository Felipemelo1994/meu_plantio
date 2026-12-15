import { stateByUf } from '../lib/brStates';

/** Contorno dos estados (UFs) de uma região, juntos na mesma escala e no tamanho pedido; se desenha ao aparecer. */
export function StateShape({ ufs, size = 56, className = '' }: { ufs: string[]; size?: number; className?: string }) {
  const states = ufs.map(stateByUf).filter((s) => !!s);
  if (!states.length) return null;
  const pts = states.flatMap((s) => s.rings.flat());
  const lons = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  const [minLon, maxLon, minLat, maxLat] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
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
    <svg
      className={`state-shape ${className}`}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={states.map((st) => st.name).join(', ')}
    >
      {states.map((st) => {
        const d = pathOf(st.rings);
        return (
          <g key={st.uf}>
            <path d={d} className="state-shape-fill" />
            <path d={d} pathLength={1} className="state-shape-line" />
          </g>
        );
      })}
    </svg>
  );
}
