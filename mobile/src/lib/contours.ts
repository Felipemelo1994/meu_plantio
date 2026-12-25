import { useEffect, useRef, useState } from 'react';
import type { FeatureCollection, LineString } from 'geojson';
import { decode } from 'fast-png';
import { boxBlur, contourLines, lineLength, simplify, smooth } from './contourMath';
import { TERRAIN_TILES } from './mapStyle';

/**
 * Curvas de nível do modo topográfico, como na web: baixa os tiles de altitude da área visível, monta uma grade,
 * suaviza e traça as curvas (lib/contourMath, a mesma matemática). No app o cálculo roda na thread do JavaScript,
 * em partes, com uma área menor que a da web (a tela é menor).
 */

export interface ContourView {
  zoom: number;
  /** [oeste, sul, leste, norte]. */
  bounds: [number, number, number, number];
  center: [number, number];
}

export type ContourCollection = FeatureCollection<LineString, { ele: number; major: boolean }>;

export const EMPTY_CONTOURS: ContourCollection = { type: 'FeatureCollection', features: [] };

/**
 * Espaçamento das curvas pelo zoom (o mesmo da web). De perto, uma curva a cada 5 m; de longe, mais espaçadas para
 * não virar um borrão. A cada 5 curvas, uma mestra (mais grossa).
 */
function contourInterval(zoom: number) {
  if (zoom >= 14) return { interval: 5, majorEvery: 5 };
  if (zoom >= 12) return { interval: 10, majorEvery: 5 };
  if (zoom >= 10) return { interval: 20, majorEvery: 5 };
  return { interval: 50, majorEvery: 4 };
}

const TILE = 256;
const MAX_COLS = 4;
const MAX_ROWS = 6;
const CACHE_LIMIT = 60;

const lngToTile = (lng: number, z: number) => ((lng + 180) / 360) * 2 ** z;
const latToTile = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

interface Job {
  z: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  interval: number;
  majorEvery: number;
  blur: number;
}

/** Tiles de altitude da área visível no zoom certo, limitados em volta do centro (inclinado, a área vai longe). */
function jobFor(view: ContourView): Job {
  const z = Math.max(8, Math.min(14, Math.floor(view.zoom)));
  const n = 2 ** z;
  const [west, south, east, north] = view.bounds;
  const cx = Math.floor(lngToTile(view.center[0], z));
  const cy = Math.floor(latToTile(view.center[1], z));
  const clamp = (v: number) => Math.max(0, Math.min(n - 1, v));
  let x0 = clamp(Math.floor(lngToTile(west, z)));
  let x1 = clamp(Math.floor(lngToTile(east, z)));
  let y0 = clamp(Math.floor(latToTile(north, z)));
  let y1 = clamp(Math.floor(latToTile(south, z)));
  if (x1 - x0 + 1 > MAX_COLS) {
    x0 = Math.max(x0, cx - Math.floor(MAX_COLS / 2));
    x1 = Math.min(x1, x0 + MAX_COLS - 1);
  }
  if (y1 - y0 + 1 > MAX_ROWS) {
    y0 = Math.max(y0, cy - Math.floor(MAX_ROWS / 2));
    y1 = Math.min(y1, y0 + MAX_ROWS - 1);
  }
  return { z, x0, y0, x1, y1, ...contourInterval(view.zoom), blur: z >= 13 ? 3 : z >= 11 ? 2 : 1 };
}

const jobKey = (j: Job) => [j.z, j.x0, j.y0, j.x1, j.y1, j.interval].join('|');

/** Altitudes de um tile (formato terrarium: a cor de cada pixel é a altitude codificada). */
async function decodeTile(z: number, x: number, y: number): Promise<Float32Array | null> {
  const url = TERRAIN_TILES.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  const res = await fetch(url);
  if (!res.ok) return null;
  const png = decode(new Uint8Array(await res.arrayBuffer()));
  if (png.width !== TILE || png.height !== TILE || png.depth !== 8) return null;
  const data = png.data as Uint8Array;
  const step = png.channels;
  const out = new Float32Array(TILE * TILE);
  for (let i = 0, p = 0; i < out.length; i++, p += step) out[i] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
  return out;
}

const cache = new Map<string, Promise<Float32Array | null>>();
function tile(z: number, x: number, y: number) {
  const key = `${z}/${x}/${y}`;
  let entry = cache.get(key);
  if (entry) cache.delete(key); // volta para o fim: o mais usado fica
  else entry = decodeTile(z, x, y).catch(() => null);
  cache.set(key, entry);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return entry;
}

/** Deixa a interface respirar entre as partes pesadas do cálculo. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

async function run(job: Job, stale: () => boolean): Promise<ContourCollection | null> {
  const cols = job.x1 - job.x0 + 1;
  const rows = job.y1 - job.y0 + 1;
  const w = cols * TILE;
  const h = rows * TILE;
  const tiles = await Promise.all(
    Array.from({ length: cols * rows }, (_, n) => tile(job.z, job.x0 + (n % cols), job.y0 + Math.floor(n / cols))),
  );
  if (stale()) return null;

  const grid = new Float32Array(w * h);
  const valid = new Uint8Array(w * h);
  let sum = 0;
  let count = 0;
  tiles.forEach((data, n) => {
    if (!data) return;
    const ox = (n % cols) * TILE;
    const oy = Math.floor(n / cols) * TILE;
    for (let y = 0; y < TILE; y++) {
      const row = (oy + y) * w + ox;
      grid.set(data.subarray(y * TILE, (y + 1) * TILE), row);
      valid.fill(1, row, row + TILE);
    }
    for (let i = 0; i < data.length; i += 7) {
      sum += data[i];
      count++;
    }
  });
  if (!count) return EMPTY_CONTOURS;
  // Tile que falhou: preenchido com a média só para o desfoque não espalhar buracos; as células dele ficam de fora
  if (tiles.some((t) => !t)) {
    const mean = sum / count;
    for (let i = 0; i < grid.length; i++) if (!valid[i]) grid[i] = mean;
  }

  await breathe();
  if (stale()) return null;
  const smoothGrid = boxBlur(boxBlur(grid, w, h, job.blur), w, h, job.blur);
  await breathe();
  if (stale()) return null;
  const lines = contourLines(smoothGrid, w, h, job.interval, job.majorEvery, valid);
  await breathe();
  if (stale()) return null;

  const scale = TILE * 2 ** job.z;
  const ox = job.x0 * TILE + 0.5; // centro do pixel
  const oy = job.y0 * TILE + 0.5;
  const features: ContourCollection['features'] = [];
  for (const line of lines) {
    if (lineLength(line.points) < 14) continue; // anéis minúsculos: ruído do modelo de terreno
    const pts = smooth(simplify(line.points, 0.45));
    const coordinates: [number, number][] = [];
    for (let i = 0; i < pts.length; i += 2) {
      const lng = ((ox + pts[i]) / scale) * 360 - 180;
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (oy + pts[i + 1])) / scale))) * 180) / Math.PI;
      coordinates.push([Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6]);
    }
    features.push({ type: 'Feature', properties: { ele: line.ele, major: line.major }, geometry: { type: 'LineString', coordinates } });
  }
  return { type: 'FeatureCollection', features };
}

/**
 * Curvas da área que o mapa mostra. Recalcula quando o mapa para de mexer (`view` muda) e só se a área de tiles ou o
 * espaçamento mudaram; um cálculo que ficou para trás é descartado.
 */
export function useContours(view: ContourView | null, enabled: boolean) {
  const [data, setData] = useState<ContourCollection>(EMPTY_CONTOURS);
  const seq = useRef(0);
  const doneKey = useRef('');

  useEffect(() => {
    if (!enabled || !view) return;
    const job = jobFor(view);
    const key = jobKey(job);
    // Qualquer cálculo a caminho fica para trás (mesmo voltando para a área que já está desenhada)
    const id = ++seq.current;
    if (key === doneKey.current) return;
    const timer = setTimeout(() => {
      run(job, () => id !== seq.current).then(
        (result) => {
          if (!result || id !== seq.current) return;
          doneKey.current = key;
          setData(result);
        },
        () => {
          /* sem curvas desta vez; o mapa segue normal */
        },
      );
    }, 150);
    return () => clearTimeout(timer);
  }, [view, enabled]);

  // Saindo do topográfico: descarta o cálculo a caminho, e a próxima volta recalcula do zero
  useEffect(() => {
    if (!enabled) {
      seq.current++;
      doneKey.current = '';
    }
  }, [enabled]);

  return enabled ? data : EMPTY_CONTOURS;
}
