/**
 * Worker das curvas de nível: baixa os tiles de altitude (os mesmos do relevo 3D), monta uma grade,
 * suaviza e traça as curvas. Fica fora da thread principal para o mapa não travar ao arrastar.
 */
import { boxBlur, contourLines, lineLength, simplify, smooth } from './contourMath';

export interface ContourJob {
  id: number;
  /** Modelo de URL com {z}, {x} e {y}. */
  url: string;
  encoding: 'terrarium' | 'mapbox';
  z: number;
  /** Faixa de tiles (inclusiva). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  interval: number;
  majorEvery: number;
  blur: number;
}

export interface ContourFeature {
  type: 'Feature';
  properties: { ele: number; major: boolean };
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

export type ContourReply = { id: number; features: ContourFeature[] } | { id: number; error: string };

const TILE = 256;
const CACHE_LIMIT = 160;
const cache = new Map<string, Promise<Float32Array | null>>();

async function decodeTile(job: ContourJob, x: number, y: number): Promise<Float32Array | null> {
  const url = job.url.replace('{z}', String(job.z)).replace('{x}', String(x)).replace('{y}', String(y));
  const res = await fetch(url);
  if (!res.ok) return null;
  // Sem conversão de cor: os valores RGB são a altitude codificada, não uma imagem.
  const bitmap = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const canvas = new OffscreenCanvas(TILE, TILE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bitmap, 0, 0, TILE, TILE);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, TILE, TILE);
  const out = new Float32Array(TILE * TILE);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] =
      job.encoding === 'mapbox'
        ? -10000 + (data[p] * 65536 + data[p + 1] * 256 + data[p + 2]) * 0.1
        : data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
  }
  return out;
}

function tile(job: ContourJob, x: number, y: number) {
  const key = `${job.url}|${job.z}/${x}/${y}`;
  let entry = cache.get(key);
  if (entry) {
    cache.delete(key); // volta para o fim: o mais usado fica
  } else {
    entry = decodeTile(job, x, y).catch(() => null);
  }
  cache.set(key, entry);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return entry;
}

async function run(job: ContourJob): Promise<ContourFeature[]> {
  const cols = job.x1 - job.x0 + 1;
  const rows = job.y1 - job.y0 + 1;
  const w = cols * TILE;
  const h = rows * TILE;
  const grid = new Float32Array(w * h);
  const valid = new Uint8Array(w * h);

  const tiles = await Promise.all(
    Array.from({ length: cols * rows }, (_, n) => tile(job, job.x0 + (n % cols), job.y0 + Math.floor(n / cols))),
  );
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
  if (!count) return [];
  // Tile que falhou: preenchido com a média só para o desfoque não espalhar buracos; as células dele ficam de fora.
  if (tiles.some((t) => !t)) {
    const mean = sum / count;
    for (let i = 0; i < grid.length; i++) if (!valid[i]) grid[i] = mean;
  }

  const smoothGrid = boxBlur(boxBlur(grid, w, h, job.blur), w, h, job.blur);
  const lines = contourLines(smoothGrid, w, h, job.interval, job.majorEvery, valid);

  const scale = TILE * 2 ** job.z;
  const ox = job.x0 * TILE + 0.5; // centro do pixel
  const oy = job.y0 * TILE + 0.5;
  const features: ContourFeature[] = [];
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
  return features;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ContourJob>) => void) | null;
  postMessage: (message: ContourReply) => void;
};

scope.onmessage = (event) => {
  const job = event.data;
  run(job).then(
    (features) => scope.postMessage({ id: job.id, features }),
    (error: unknown) => scope.postMessage({ id: job.id, error: String(error) }),
  );
};
