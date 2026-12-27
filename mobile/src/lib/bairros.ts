import Storage from 'expo-sqlite/kv-store';
import type { FeatureCollection, LineString } from 'geojson';
import { fold } from './ibge';

/**
 * Bairros de uma cidade, do OpenStreetMap (API pública Overpass). O IBGE não tem bairros (só municípios e distritos);
 * o OpenStreetMap tem, e guarda em cada município o código do IBGE, que é o id das cidades do app.
 *
 * Vêm de dois jeitos: os bairros oficiais com contorno (limite administrativo de nível 10) e os lugares com nome
 * marcados como ponto (bairros, conjuntos e comunidades). Nem toda cidade tem: nas pequenas a lista pode vir vazia.
 * A lista fica guardada no aparelho por um mês (serve sem internet); os contornos ficam só na memória.
 */
export type Bairro = {
  /** Id do OpenStreetMap: `r123` (bairro com contorno) ou `n456` (lugar marcado como ponto). */
  id: string;
  name: string;
  /** Centro do bairro: [longitude, latitude]. */
  center: [number, number];
  /** Com contorno: o retângulo que cobre o bairro ([oeste, sul, leste, norte]); marcado como ponto: nulo. */
  bounds: [number, number, number, number] | null;
};

/** Servidores públicos do Overpass: se um falha ou demora, tenta o seguinte. */
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const TIMEOUT_MS = 12_000;
const USER_AGENT = 'MeuPlantio/1.0 (app Android; bairros no mapa)';
const KEY = (cityId: number) => `meuplantio.osm.bairros.${cityId}`;
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

const listCache = new Map<number, Promise<Bairro[]>>();
const shapeCache = new Map<string, Promise<FeatureCollection<LineString>>>();

type OsmBounds = { minlat: number; minlon: number; maxlat: number; maxlon: number };
type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  bounds?: OsmBounds;
  tags?: Record<string, string>;
  members?: { type: string; role: string; geometry?: { lat: number; lon: number }[] }[];
};

async function overpass(query: string): Promise<OsmElement[]> {
  let last: unknown = null;
  for (const url of SERVERS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        // O servidor principal recusa (406) o identificador padrão do Android ("okhttp"): o app diz o nome dele
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': USER_AGENT },
        body: `data=${encodeURIComponent(query)}`,
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`Overpass respondeu ${res.status}`);
      return ((await res.json()) as { elements: OsmElement[] }).elements;
    } catch (e) {
      last = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw last instanceof Error ? last : new Error('Sem resposta do OpenStreetMap');
}

/** Bairros da cidade (código do IBGE), em ordem alfabética. */
export function bairrosOf(cityId: number): Promise<Bairro[]> {
  const cached = listCache.get(cityId);
  if (cached) return cached;
  const job = (async () => {
    const saved = Storage.getItemSync(KEY(cityId));
    if (saved) {
      const { at, list } = JSON.parse(saved) as { at: number; list: Bairro[] };
      if (Date.now() - at < MAX_AGE_MS) return list;
    }
    const elements = await overpass(
      `[out:json][timeout:25];
area["IBGE:GEOCODIGO"="${cityId}"]->.c;
rel["boundary"="administrative"]["admin_level"="10"](area.c);
out tags bb;
node["place"~"^(suburb|neighbourhood|quarter)$"](area.c);
out;`,
    );
    // Os bairros com contorno primeiro: um lugar marcado com o mesmo nome é o mesmo bairro
    const byName = new Map<string, Bairro>();
    for (const e of elements) {
      const name = e.tags?.name?.trim();
      if (!name || byName.has(fold(name))) continue;
      if (e.type === 'relation' && e.bounds) {
        const b = e.bounds;
        byName.set(fold(name), {
          id: `r${e.id}`,
          name,
          center: [(b.minlon + b.maxlon) / 2, (b.minlat + b.maxlat) / 2],
          bounds: [b.minlon, b.minlat, b.maxlon, b.maxlat],
        });
      } else if (e.type === 'node' && e.lat != null && e.lon != null) {
        byName.set(fold(name), { id: `n${e.id}`, name, center: [e.lon, e.lat], bounds: null });
      }
    }
    const list = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    Storage.setItemSync(KEY(cityId), JSON.stringify({ at: Date.now(), list }));
    return list;
  })();
  listCache.set(cityId, job);
  // Falhou (sem internet): a próxima tentativa busca de novo
  job.catch(() => listCache.delete(cityId));
  return job;
}

/** Contorno de um bairro com contorno (id `r...`), em linhas: basta para desenhar a borda tracejada. */
export function bairroOutline(id: string): Promise<FeatureCollection<LineString>> {
  const cached = shapeCache.get(id);
  if (cached) return cached;
  const job = (async () => {
    const [rel] = await overpass(`[out:json][timeout:25];rel(${Number(id.slice(1))});out geom;`);
    const features = (rel?.members ?? [])
      .filter((m) => m.type === 'way' && m.geometry && m.geometry.length > 1)
      .map((m) => ({
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates: m.geometry!.map((p) => [p.lon, p.lat]) },
      }));
    if (!features.length) throw new Error('Bairro sem contorno');
    return { type: 'FeatureCollection' as const, features };
  })();
  shapeCache.set(id, job);
  job.catch(() => shapeCache.delete(id));
  return job;
}
