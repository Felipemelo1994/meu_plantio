import { z } from 'zod';
import type { Ring } from '../db/schema';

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

/** O contorno cruza a si mesmo (formato de laço)? Lados vizinhos não contam: eles dividem o vértice. */
export function selfIntersects(ring: Ring) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // primeiro e último lados se encontram no vértice 0
      if (segmentsTouch(a, b, ring[j], ring[(j + 1) % n])) return true;
    }
  }
  return false;
}

/**
 * Área em m², no plano local da própria área (metros a partir do primeiro vértice). Para terrenos de
 * até alguns km o erro é mínimo, e pontos em linha dão área zero (a fórmula esférica não dá).
 */
export function ringAreaM2(ring: Ring) {
  const rad = Math.PI / 180;
  const R = 6371008.8;
  const [lon0, lat0] = ring[0];
  const kx = Math.cos(lat0 * rad) * R * rad;
  const ky = R * rad;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += (x1 - lon0) * kx * ((y2 - lat0) * ky) - (x2 - lon0) * kx * ((y1 - lat0) * ky);
  }
  return Math.abs(sum / 2);
}

/**
 * Áreas desenhadas no mapa (núcleo e plantios): um contorno de 3 a 300 pontos [longitude, latitude],
 * sem pontos repetidos, sem cruzar a si mesmo e com área de verdade (pontos em linha não servem).
 * Se o primeiro ponto vier repetido no fim (polígono fechado), a repetição sai.
 */
export const ringSchema = (label: string) =>
  z
    .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]), {
      error: `Desenhe a área ${label} no mapa`,
    })
    .transform((pts): Ring => {
      const [first, last] = [pts[0], pts[pts.length - 1]];
      return pts.length > 1 && first[0] === last[0] && first[1] === last[1] ? pts.slice(0, -1) : pts;
    })
    .refine((pts) => pts.length >= 3, `A área ${label} precisa de pelo menos 3 pontos`)
    .refine((pts) => pts.length <= 300, `A área ${label} tem pontos demais (máximo 300)`)
    .refine((pts) => new Set(pts.map(([x, y]) => `${x},${y}`)).size === pts.length, `A área ${label} tem pontos repetidos`)
    // O laço vem antes: um "8" simétrico tem área zero, mas o problema dele é cruzar
    .refine((pts) => pts.length < 3 || !selfIntersects(pts), `O contorno da área ${label} cruza a si mesmo`)
    .refine((pts) => pts.length < 3 || ringAreaM2(pts) >= 1, `A área ${label} está vazia (os pontos estão em linha)`);

/** O ponto está dentro do contorno? (raio cruzando as arestas; serve para áreas pequenas como bairros e sítios) */
export function insideRing(lon: number, lat: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Plantio que contém o local (o primeiro pelo nome, se as áreas se sobrepõem), ou null. */
export function plantioAt<T extends { id: string; name: string; area: Ring }>(
  plantios: T[],
  lat: number | null | undefined,
  lon: number | null | undefined,
): string | null {
  if (lat == null || lon == null) return null;
  const hit = [...plantios].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).find((p) => insideRing(lon, lat, p.area));
  return hit?.id ?? null;
}
