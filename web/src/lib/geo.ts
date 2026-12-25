import type { FeatureCollection } from 'geojson';

/** Contorno de uma área no mapa: pontos [longitude, latitude], sem repetir o primeiro no fim. */
export type Ring = [number, number][];

/** Área desenhada no mapa: a de um núcleo ou a de um plantio dele. */
export interface MapArea {
  id: string;
  kind: 'nucleo' | 'plantio';
  nucleoId: string;
  name: string;
  area: Ring;
}

/** Retângulo [oeste, sul, leste, norte] que cobre os contornos, ou null sem nenhum ponto. */
export function ringsBounds(rings: Ring[]): [number, number, number, number] | null {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      if (lon < w) w = lon;
      if (lon > e) e = lon;
      if (lat < s) s = lat;
      if (lat > n) n = lat;
    }
  }
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

/** O ponto está dentro do contorno? */
export function insideRing(lon: number, lat: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

type Point = [number, number];

/** Os segmentos AB e CD se cruzam ou se tocam? (no plano lon/lat, suficiente para áreas de alguns km) */
function segmentsTouch(a: Point, b: Point, c: Point, d: Point) {
  const cross = (o: Point, p: Point, q: Point) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const onSegment = (p: Point, q: Point, r: Point) =>
    Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return (
    (d1 === 0 && onSegment(c, d, a)) ||
    (d2 === 0 && onSegment(c, d, b)) ||
    (d3 === 0 && onSegment(a, b, c)) ||
    (d4 === 0 && onSegment(a, b, d))
  );
}

/** O contorno cruza a si mesmo (formato de laço)? Lados vizinhos não contam: eles dividem o vértice. A API usa a mesma regra. */
export function selfIntersects(ring: Ring) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // primeiro e último lados se encontram no vértice 0
      if (segmentsTouch(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Onde o plantio fica em relação à área do núcleo: todo dentro, parte fora ou todo fora. */
export function placementIn(area: Ring, outer: Ring): 'dentro' | 'parte' | 'fora' {
  const inside = area.filter(([x, y]) => insideRing(x, y, outer)).length;
  const crosses = area.some((a, i) => {
    const b = area[(i + 1) % area.length];
    return outer.some((c, j) => segmentsTouch(a, b, c, outer[(j + 1) % outer.length]));
  });
  if (inside === area.length && !crosses) return 'dentro';
  if (inside === 0 && !crosses && !outer.some(([x, y]) => insideRing(x, y, area))) return 'fora';
  return 'parte';
}

/** Área aproximada em metros quadrados (projeção plana local: boa para bairros e sítios). */
export function ringArea(ring: Ring) {
  if (ring.length < 3) return 0;
  const lat0 = (ring.reduce((s, p) => s + p[1], 0) / ring.length) * (Math.PI / 180);
  const kx = 111_320 * Math.cos(lat0);
  const ky = 110_540;
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * kx * (ring[i][1] * ky) - ring[i][0] * kx * (ring[j][1] * ky);
  }
  return Math.abs(sum) / 2;
}

/** "3,2 ha" ou "850 m²" */
export function formatArea(ring: Ring) {
  const m2 = ringArea(ring);
  if (m2 >= 100_000_000) return `${Math.round(m2 / 1_000_000).toLocaleString('pt-BR')} km²`;
  if (m2 >= 10_000) return `${(m2 / 10_000).toLocaleString('pt-BR', { maximumFractionDigits: m2 >= 1_000_000 ? 0 : 1 })} ha`;
  return `${Math.round(m2).toLocaleString('pt-BR')} m²`;
}

/** Contornos → GeoJSON (polígonos fechados) para as camadas do mapa. */
export function areasGeoJSON(areas: { id: string; kind: string; name: string; area: Ring }[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: areas
      .filter((a) => a.area.length >= 3)
      .map((a) => ({
        type: 'Feature',
        id: a.id,
        properties: { id: a.id, kind: a.kind, name: a.name },
        geometry: { type: 'Polygon', coordinates: [[...a.area, a.area[0]]] },
      })),
  };
}
