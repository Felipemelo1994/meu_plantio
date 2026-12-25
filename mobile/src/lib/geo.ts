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
