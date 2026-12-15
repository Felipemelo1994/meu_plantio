import type { GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import type { ContourFeature, ContourJob, ContourReply } from './contourWorker';
import { CONTOUR_SOURCE, MAP_SOURCES } from './mapStyle';

/**
 * Espaçamento das curvas pelo zoom. Manaus vai de ~10 a ~130 m: de perto, uma curva a cada 5 m;
 * de longe, mais espaçadas para não virar um borrão. A cada 5 curvas, uma mestra (mais grossa).
 */
export function contourInterval(zoom: number) {
  if (zoom >= 14) return { interval: 5, majorEvery: 5 };
  if (zoom >= 12) return { interval: 10, majorEvery: 5 };
  if (zoom >= 10) return { interval: 20, majorEvery: 5 };
  return { interval: 50, majorEvery: 4 };
}

const MAX_COLS = 7;
const MAX_ROWS = 6;

const lngToTile = (lng: number, z: number) => ((lng + 180) / 360) * 2 ** z;
const latToTile = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

/** Pedido para a área visível: tiles de altitude no zoom certo, limitados em volta do centro (no 3D a área vai até o horizonte). */
function jobFor(map: MapLibre): ContourJob {
  const zoom = map.getZoom();
  // Um pixel do tile de altitude para cada dois da tela; acima do 14 o dado não tem mais detalhe.
  const z = Math.max(8, Math.min(14, Math.floor(zoom)));
  const n = 2 ** z;
  const bounds = map.getBounds();
  const center = map.getCenter();
  const cx = Math.floor(lngToTile(center.lng, z));
  const cy = Math.floor(latToTile(center.lat, z));
  const clamp = (v: number) => Math.max(0, Math.min(n - 1, v));
  // Um tile a mais em cada lado: ao arrastar um pouco, as curvas já estão lá.
  let x0 = clamp(Math.floor(lngToTile(bounds.getWest(), z)) - 1);
  let x1 = clamp(Math.floor(lngToTile(bounds.getEast(), z)) + 1);
  let y0 = clamp(Math.floor(latToTile(bounds.getNorth(), z)) - 1);
  let y1 = clamp(Math.floor(latToTile(bounds.getSouth(), z)) + 1);
  if (x1 - x0 + 1 > MAX_COLS) {
    x0 = Math.max(x0, cx - Math.floor(MAX_COLS / 2));
    x1 = Math.min(x1, x0 + MAX_COLS - 1);
  }
  if (y1 - y0 + 1 > MAX_ROWS) {
    y0 = Math.max(y0, cy - Math.floor(MAX_ROWS / 2));
    y1 = Math.min(y1, y0 + MAX_ROWS - 1);
  }
  return {
    id: 0,
    url: MAP_SOURCES.terrain,
    encoding: MAP_SOURCES.terrainEncoding,
    z,
    x0,
    y0,
    x1,
    y1,
    ...contourInterval(zoom),
    blur: z >= 13 ? 3 : z >= 11 ? 2 : 1,
  };
}

const jobKey = (j: ContourJob) => [j.url, j.z, j.x0, j.y0, j.x1, j.y1, j.interval].join('|');

/**
 * Curvas de nível do modo topográfico. `start` passa a acompanhar o mapa (recalcula quando ele para de
 * mexer), `stop` para de acompanhar. Os dados vão para a fonte GeoJSON CONTOUR_SOURCE do estilo.
 */
export function createContours(map: MapLibre) {
  let worker: Worker | null = null;
  let seq = 0;
  let pendingKey = '';
  let data: { key: string; features: ContourFeature[] } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingStyle = false;

  const apply = () => {
    if (!data) return;
    const source = map.getSource<GeoJSONSource>(CONTOUR_SOURCE);
    if (source) {
      source.setData({ type: 'FeatureCollection', features: data.features });
      return;
    }
    // Estilo ainda carregando: tenta de novo quando ele estiver pronto.
    if (waitingStyle) return;
    waitingStyle = true;
    map.once('styledata', () => {
      waitingStyle = false;
      apply();
    });
  };

  const onReply = (event: MessageEvent<ContourReply>) => {
    const reply = event.data;
    if (reply.id !== seq) return; // resposta de um pedido que já ficou para trás
    const key = pendingKey;
    pendingKey = '';
    if ('error' in reply) return; // sem curvas desta vez; o mapa segue normal
    data = { key, features: reply.features };
    apply();
  };

  const request = () => {
    const job = jobFor(map);
    const key = jobKey(job);
    if (pendingKey === key) return; // o mesmo pedido já está a caminho
    if (data?.key === key) {
      seq++; // descarta um pedido de outra área que ainda esteja a caminho
      pendingKey = '';
      return apply();
    }
    pendingKey = key;
    job.id = ++seq;
    if (!worker) {
      worker = new Worker(new URL('./contourWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = onReply;
    }
    worker.postMessage(job);
  };

  const onMoveEnd = () => {
    clearTimeout(timer);
    timer = setTimeout(request, 150);
  };

  return {
    start() {
      map.on('moveend', onMoveEnd);
      request();
    },
    stop() {
      map.off('moveend', onMoveEnd);
      clearTimeout(timer);
      pendingKey = '';
    },
    dispose() {
      this.stop();
      worker?.terminate();
      worker = null;
    },
  };
}
