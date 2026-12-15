import { useId, useState, type CSSProperties } from 'react';
import { stateByUf, type BrState } from '../../lib/brStates';
import { formatNumber, plural } from '../../lib/format';
import { ChartCard, DataTable } from './ChartCard';
import { InsetBaseMap, type InsetProjection } from './InsetBaseMap';
import { useWidth } from './motion';

/*
 * Mapa do(s) estado(s) das regiões com as áreas de plantio de mariri e chacrona.
 * À esquerda, o estado inteiro (contorno do IBGE) com o plantio marcado; à direita, o zoom sobre as plantas:
 * cada grupo vira uma área (o contorno que envolve as plantas dele) e cada planta um ponto com brilho.
 */

export interface MapPlant {
  id: string;
  species: string;
  latitude: number;
  longitude: number;
}

type GroupKey = 'mariri' | 'chacrona' | 'outras';

const GROUPS: { key: GroupKey; label: string; color: string; hint: string }[] = [
  { key: 'mariri', label: 'Mariri', color: 'var(--series-mariri)', hint: 'mariri e jagube' },
  { key: 'chacrona', label: 'Chacrona', color: 'var(--series-chacrona)', hint: 'chacrona' },
  { key: 'outras', label: 'Outras espécies', color: 'var(--text-muted)', hint: 'demais espécies' },
];

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function speciesGroup(species: string): GroupKey {
  const s = strip(species);
  if (/mariri|jagube|caapi|banisteriopsis/.test(s)) return 'mariri';
  if (/chacrona|psychotria/.test(s)) return 'chacrona';
  return 'outras';
}

type BBox = { minLon: number; maxLon: number; minLat: number; maxLat: number };
type Rect = { x: number; y: number; w: number; h: number };

function bboxOf(pts: [number, number][]): BBox {
  const b = { minLon: Infinity, maxLon: -Infinity, minLat: Infinity, maxLat: -Infinity };
  for (const [lon, lat] of pts) {
    b.minLon = Math.min(b.minLon, lon);
    b.maxLon = Math.max(b.maxLon, lon);
    b.minLat = Math.min(b.minLat, lat);
    b.maxLat = Math.max(b.maxLat, lat);
  }
  return b;
}

/** Projeção equirretangular (corrigida pelo cosseno da latitude) que encaixa `b` em `r`, centralizada. */
function fit(b: BBox, r: Rect) {
  const k = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180);
  const w = (b.maxLon - b.minLon) * k || 1e-6;
  const h = b.maxLat - b.minLat || 1e-6;
  const s = Math.min(r.w / w, r.h / h);
  const ox = r.x + (r.w - w * s) / 2;
  const oy = r.y + (r.h - h * s) / 2;
  const project = (lon: number, lat: number): [number, number] => [ox + (lon - b.minLon) * k * s, oy + (b.maxLat - lat) * s];
  const invert = (x: number, y: number): [number, number] => [b.minLon + (x - ox) / (k * s), b.maxLat - (y - oy) / s];
  return { project, invert, s, k };
}

/** Amplia `b` para ter a mesma proporção de `r` (o zoom ocupa o quadro todo). */
function matchAspect(b: BBox, r: Rect): BBox {
  const k = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180);
  const w = (b.maxLon - b.minLon) * k;
  const h = b.maxLat - b.minLat;
  const target = r.w / r.h;
  if (w / h < target) {
    const extra = (h * target - w) / k / 2;
    return { ...b, minLon: b.minLon - extra, maxLon: b.maxLon + extra };
  }
  const extra = (w / target - h) / 2;
  return { ...b, minLat: b.minLat - extra, maxLat: b.maxLat + extra };
}

const ringPath = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('') + 'Z';

/** Agrupa pontos próximos (ligação simples): cada grupo vira uma área. */
function clusters(pts: [number, number][], dist: number) {
  const parent = pts.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++)
      if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) <= dist) parent[find(i)] = find(j);
  const out = new Map<number, [number, number][]>();
  pts.forEach((p, i) => out.set(find(i), [...(out.get(find(i)) ?? []), p]));
  return [...out.values()];
}

/** Envoltória convexa (cadeia monótona). */
function hull(pts: [number, number][]) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const deg = (v: number, pos: string, neg: string) =>
  `${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}° ${v < 0 ? neg : pos}`;

function niceStep(span: number, count: number) {
  const raw = span / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  return ([1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw) as number;
}

const H = 330;

export function PlantingMapCard({
  plants,
  ufs,
  title,
  place,
  subtitle,
  onSelect,
  className,
}: {
  plants: MapPlant[];
  /** Estados desenhados à esquerda (as UFs das regiões mostradas). */
  ufs: string[];
  title: string;
  /** Nome do lugar no zoom (ex.: "Jardim do Norte", "2ª Região"). */
  place: string;
  subtitle?: string;
  onSelect?: (id: string) => void;
  className?: string;
}) {
  const grouped = plants.map((p) => ({ ...p, group: speciesGroup(p.species) }));
  const counts = Object.fromEntries(GROUPS.map((g) => [g.key, grouped.filter((p) => p.group === g.key).length])) as Record<
    GroupKey,
    number
  >;
  const species = new Map<string, { group: GroupKey; name: string; count: number }>();
  for (const p of grouped) {
    const cur = species.get(p.species);
    if (cur) cur.count++;
    else species.set(p.species, { group: p.group, name: p.species, count: 1 });
  }
  const rows = [...species.values()].sort(
    (a, b) => GROUPS.findIndex((g) => g.key === a.group) - GROUPS.findIndex((g) => g.key === b.group) || b.count - a.count,
  );

  return (
    <ChartCard
      title={title}
      subtitle={subtitle ?? 'Áreas de mariri e chacrona'}
      className={className}
      table={
        <DataTable
          columns={[{ label: 'Grupo' }, { label: 'Espécie' }, { label: 'Plantas', numeric: true }]}
          rows={rows.map((r) => [GROUPS.find((g) => g.key === r.group)!.label, r.name, formatNumber(r.count)])}
        />
      }
    >
      <MapPlot plants={grouped} ufs={ufs} place={place} onSelect={onSelect} />
      <ul className="am-legend">
        {GROUPS.map((g) => (
          <li key={g.key}>
            <span className={`am-key is-${g.key}`} style={{ '--tone': g.color } as CSSProperties} />
            <span>
              <strong>{g.label}</strong>
              <small>{g.hint}</small>
            </span>
            <span className="mono-figure">{formatNumber(counts[g.key])}</span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

function MapPlot({
  plants,
  ufs,
  place,
  onSelect,
}: {
  plants: (MapPlant & { group: GroupKey })[];
  ufs: string[];
  place: string;
  onSelect?: (id: string) => void;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const [hover, setHover] = useState<string | null>(null);
  const [base, setBase] = useState<InsetProjection | null>(null);
  const narrow = width < 620;

  // Estado inteiro (à esquerda, ou em cima quando estreito)
  const stateBox: Rect = narrow ? { x: 8, y: 10, w: width - 16, h: 170 } : { x: 6, y: 18, w: Math.min(width * 0.4, 380), h: H - 40 };
  const states = [...new Set(ufs)].map(stateByUf).filter((x): x is BrState => !!x);
  if (!states.length) states.push(stateByUf('AM')!);
  const st = fit(bboxOf(states.flatMap((x) => x.rings.flat())), stateBox);
  const statePaths = states.map((x) => {
    const b = bboxOf(x.rings.flat());
    return {
      uf: x.uf,
      name: x.name,
      d: x.rings.map((r) => ringPath(r.map(([lon, lat]) => st.project(lon, lat)))).join(''),
      label: st.project((b.minLon + b.maxLon) / 2, (b.minLat + b.maxLat) / 2),
    };
  });
  // Marco do plantio: o centro das plantas (ou do primeiro estado, sem plantas no mapa)
  const center: [number, number] = plants.length
    ? [plants.reduce((a, p) => a + p.longitude, 0) / plants.length, plants.reduce((a, p) => a + p.latitude, 0) / plants.length]
    : (() => {
        const b = bboxOf(states[0].rings.flat());
        return [(b.minLon + b.maxLon) / 2, (b.minLat + b.maxLat) / 2] as [number, number];
      })();
  const [cx, cy] = st.project(...center);

  // Zoom sobre as plantas
  const inset: Rect = narrow
    ? { x: 4, y: stateBox.y + stateBox.h + 24, w: width - 8, h: 260 }
    : { x: stateBox.x + stateBox.w + 36, y: 8, w: width - (stateBox.x + stateBox.w + 36) - 4, h: H - 16 };
  const pts: [number, number][] = plants.map((p) => [p.longitude, p.latitude]);
  const raw = pts.length
    ? bboxOf(pts)
    : { minLon: center[0] - 0.05, maxLon: center[0] + 0.05, minLat: center[1] - 0.03, maxLat: center[1] + 0.03 };
  const padLon = Math.max((raw.maxLon - raw.minLon) * 0.22, 0.012);
  const padLat = Math.max((raw.maxLat - raw.minLat) * 0.3, 0.01);
  const zb = matchAspect(
    { minLon: raw.minLon - padLon, maxLon: raw.maxLon + padLon, minLat: raw.minLat - padLat, maxLat: raw.maxLat + padLat },
    inset,
  );
  const z = fit(zb, inset);
  // Com o mapa de fundo carregado, a posição vem dele (Web Mercator); antes disso, da projeção simples
  const proj = base?.project ?? z.project;
  const svgH = narrow ? inset.y + inset.h + 6 : H;

  // Grade de coordenadas do zoom
  const step = niceStep(zb.maxLon - zb.minLon, 4);
  const lons: number[] = [];
  for (let v = Math.ceil(zb.minLon / step) * step; v < zb.maxLon; v += step) lons.push(v);
  const lats: number[] = [];
  for (let v = Math.ceil(zb.minLat / step) * step; v < zb.maxLat; v += step) lats.push(v);

  // Barra de escala (~90px)
  const kmPerPx = base?.kmPerPx ?? (111.32 * z.k) / z.s;
  const km = [0.25, 0.5, 1, 2, 5, 10, 20].find((k) => k / kmPerPx >= 70) ?? 20;
  const scalePx = km / kmPerPx;

  // Áreas por grupo: envoltória das plantas, com borda grossa arredondada (a "folga" em volta)
  // Plantas do mesmo grupo a até 70px uma da outra formam uma área; as isoladas viram uma área pequena só delas
  const areas = GROUPS.filter((g) => g.key !== 'outras').flatMap((g) =>
    clusters(
      plants.filter((p) => p.group === g.key).map((p) => proj(p.longitude, p.latitude)),
      70,
    ).map((c, ci) => ({ ...g, id: `${g.key}${ci}`, hull: hull(c), n: c.length })),
  );

  // Pequeno quadro do zoom sobre o estado e as linhas que ligam ao quadro grande
  const zoomMark = 10;
  const hovered = plants.find((p) => p.id === hover);
  const hp = hovered ? proj(hovered.longitude, hovered.latitude) : null;
  const order = [...plants].sort((a, b) => a.latitude - b.latitude || a.longitude - b.longitude);

  return (
    <div className="am-map" ref={ref}>
      <InsetBaseMap
        rect={inset}
        bounds={[
          [zb.minLon, zb.minLat],
          [zb.maxLon, zb.maxLat],
        ]}
        onProjection={setBase}
      />
      <svg width={width} height={svgH} role="img" aria-label="Mapa do Amazonas com as áreas de plantio de mariri e chacrona">
        <defs>
          <clipPath id={`clip${uid}`}>
            <rect x={inset.x} y={inset.y} width={inset.w} height={inset.h} rx={18} />
          </clipPath>
          {GROUPS.map((g) => (
            <radialGradient key={g.key} id={`glow${uid}${g.key}`}>
              <stop offset="0" stopColor={g.color} stopOpacity={g.key === 'outras' ? 0.25 : 0.55} />
              <stop offset="1" stopColor={g.color} stopOpacity="0" />
            </radialGradient>
          ))}
          <pattern id={`dots${uid}`} patternUnits="userSpaceOnUse" width="9" height="9">
            <circle cx="1.5" cy="1.5" r="0.9" fill="var(--text-muted)" fillOpacity="0.35" />
          </pattern>
        </defs>

        {/* Estado */}
        <g className="am-state">
          {statePaths.map((p) => (
            <g key={p.uf}>
              <path d={p.d} className="am-fill" fill={`url(#dots${uid})`} />
              <path d={p.d} pathLength={1} className="am-outline" />
            </g>
          ))}
          <circle cx={cx} cy={cy} r={6} className="am-pulse" />
          <circle cx={cx} cy={cy} r={6} className="am-pulse is-late" />
          <rect x={cx - zoomMark / 2} y={cy - zoomMark / 2} width={zoomMark} height={zoomMark} rx={2} className="am-zoom-mark" />
          <text x={cx - 10} y={cy + 22} textAnchor="end" className="am-city">
            {place}
          </text>
          {statePaths.map((p) => (
            <text key={p.uf} x={p.label[0]} y={p.label[1] - 14} textAnchor="middle" className="am-state-name">
              {statePaths.length > 2 ? p.uf : p.name.toUpperCase()}
            </text>
          ))}
          {narrow ? null : (
            <>
              <path d={`M${cx + zoomMark / 2},${cy - zoomMark / 2} L${inset.x},${inset.y + 18}`} pathLength={1} className="am-connector" />
              <path
                d={`M${cx + zoomMark / 2},${cy + zoomMark / 2} L${inset.x},${inset.y + inset.h - 18}`}
                pathLength={1}
                className="am-connector"
              />
            </>
          )}
        </g>

        {/* Zoom */}
        <g className="am-inset">
          <rect x={inset.x} y={inset.y} width={inset.w} height={inset.h} rx={18} className={`am-inset-bg${base ? ' has-map' : ''}`} />
          <g clipPath={`url(#clip${uid})`}>
            {(base ? [] : lons).map((v) => (
              <g
                key={`lon${v}`}
                className={z.project(v, 0)[0] > inset.x + inset.w - 70 || z.project(v, 0)[0] < inset.x + 60 ? 'no-label' : undefined}
              >
                <line x1={z.project(v, 0)[0]} x2={z.project(v, 0)[0]} y1={inset.y} y2={inset.y + inset.h} className="dash-grid-line" />
                <text x={z.project(v, 0)[0] + 4} y={inset.y + inset.h - 8} className="mono-axis">
                  {deg(v, 'L', 'O')}
                </text>
              </g>
            ))}
            {(base ? [] : lats).map((v) => (
              <g
                key={`lat${v}`}
                className={
                  z.project(zb.minLon, v)[1] > inset.y + inset.h - 26 || z.project(zb.minLon, v)[1] < inset.y + 40 ? 'no-label' : undefined
                }
              >
                <line
                  x1={inset.x}
                  x2={inset.x + inset.w}
                  y1={z.project(zb.minLon, v)[1]}
                  y2={z.project(zb.minLon, v)[1]}
                  className="dash-grid-line"
                />
                <text x={inset.x + 8} y={z.project(zb.minLon, v)[1] - 4} className="mono-axis">
                  {deg(v, 'N', 'S')}
                </text>
              </g>
            ))}
            {areas.map((a, i) =>
              a.n ? (
                <g key={a.id} className="area-blob" style={{ animationDelay: `${900 + i * 250}ms, ${2200 + i * 600}ms` }}>
                  {a.hull.length >= 3 ? (
                    <path
                      d={ringPath(a.hull)}
                      fill={a.color}
                      stroke={a.color}
                      strokeWidth={34}
                      strokeLinejoin="round"
                      className="area-shape"
                    />
                  ) : a.hull.length === 2 ? (
                    <line
                      x1={a.hull[0][0]}
                      y1={a.hull[0][1]}
                      x2={a.hull[1][0]}
                      y2={a.hull[1][1]}
                      stroke={a.color}
                      strokeWidth={34}
                      strokeLinecap="round"
                      className="area-shape"
                    />
                  ) : (
                    <circle cx={a.hull[0][0]} cy={a.hull[0][1]} r={17} fill={a.color} className="area-shape" />
                  )}
                  {a.hull.length >= 3 ? <path d={ringPath(a.hull)} fill="none" stroke={a.color} className="area-edge" /> : null}
                </g>
              ) : null,
            )}
            {order.map((p, i) => {
              const [px, py] = proj(p.longitude, p.latitude);
              const g = GROUPS.find((gg) => gg.key === p.group)!;
              return (
                <g
                  key={p.id}
                  className={`plant-dot is-${p.group}${hover && hover !== p.id ? ' is-faded' : ''}${onSelect ? ' is-link' : ''}`}
                  style={{ '--i': i, '--tone': g.color, transformOrigin: `${px}px ${py}px` } as CSSProperties}
                  onPointerEnter={() => setHover(p.id)}
                  onPointerLeave={() => setHover(null)}
                  onClick={onSelect ? () => onSelect(p.id) : undefined}
                >
                  <circle cx={px} cy={py} r={p.group === 'outras' ? 12 : 20} fill={`url(#glow${uid}${p.group})`} className="dot-glow" />
                  {p.group === 'mariri' ? (
                    <rect
                      x={px - 4.6}
                      y={py - 4.6}
                      width={9.2}
                      height={9.2}
                      rx={1.5}
                      transform={`rotate(45 ${px} ${py})`}
                      fill={g.color}
                      className="mark-ring"
                    />
                  ) : (
                    <circle cx={px} cy={py} r={p.group === 'outras' ? 3.4 : 5} fill={g.color} className="mark-ring" />
                  )}
                  <circle cx={px} cy={py} r={12} fill="transparent" />
                </g>
              );
            })}
            {hp ? <circle cx={hp[0]} cy={hp[1]} r={11} className="dot-focus" /> : null}
          </g>
          <rect x={inset.x} y={inset.y} width={inset.w} height={inset.h} rx={18} className="am-inset-border" />
          <g className="am-scale" transform={`translate(${inset.x + inset.w - scalePx - 16}, ${inset.y + 18})`}>
            <line x1={0} x2={scalePx} y1={6} y2={6} />
            <line x1={0} x2={0} y1={2} y2={10} />
            <line x1={scalePx} x2={scalePx} y1={2} y2={10} />
            <text x={scalePx / 2} y={22} textAnchor="middle" className="mono-axis">
              {km.toLocaleString('pt-BR')} km
            </text>
          </g>
          <text x={inset.x + 16} y={inset.y + 26} className="am-inset-title">
            {place} · {plural(plants.length, 'planta', 'plantas')} no mapa
          </text>
        </g>
      </svg>
      {hovered && hp ? (
        <div className="pill-tooltip" style={{ left: hp[0], top: hp[1] - 14 }} role="status">
          <strong>{hovered.species}</strong>
          <span>
            <i style={{ background: GROUPS.find((g) => g.key === hovered.group)!.color }} />
            {GROUPS.find((g) => g.key === hovered.group)!.label}
          </span>
        </div>
      ) : null}
    </div>
  );
}
