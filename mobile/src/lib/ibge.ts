import Storage from 'expo-sqlite/kv-store';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { ringsBounds, type Ring } from './geo';

/**
 * Municípios do IBGE (API pública de localidades e malhas): a lista de cidades de um estado e o contorno de cada uma.
 * A lista fica guardada no aparelho depois da primeira vez (serve sem internet); os contornos ficam só na memória.
 */
export type City = { id: number; name: string };
export type CityShape = { outline: FeatureCollection<Polygon | MultiPolygon>; bounds: [number, number, number, number] };

const API = 'https://servicodados.ibge.gov.br/api';
const KEY = (uf: string) => `meuplantio.ibge.cities.${uf}`;

const citiesCache = new Map<string, Promise<City[]>>();
const shapeCache = new Map<number, Promise<CityShape>>();

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`IBGE respondeu ${res.status}`);
  return (await res.json()) as T;
}

/** Cidades do estado, em ordem alfabética. */
export function citiesOf(uf: string): Promise<City[]> {
  const cached = citiesCache.get(uf);
  if (cached) return cached;
  const job = (async () => {
    const saved = Storage.getItemSync(KEY(uf));
    if (saved) return JSON.parse(saved) as City[];
    const raw = await getJson<{ id: number; nome: string }[]>(`${API}/v1/localidades/estados/${uf}/municipios`);
    const list = raw.map((m) => ({ id: m.id, name: m.nome })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    Storage.setItemSync(KEY(uf), JSON.stringify(list));
    return list;
  })();
  citiesCache.set(uf, job);
  // Falhou (sem internet): a próxima tentativa busca de novo
  job.catch(() => citiesCache.delete(uf));
  return job;
}

/** Contorno do município e o retângulo que o cobre. */
export function cityShape(id: number): Promise<CityShape> {
  const cached = shapeCache.get(id);
  if (cached) return cached;
  const job = (async () => {
    const outline = await getJson<FeatureCollection<Polygon | MultiPolygon>>(
      `${API}/v3/malhas/municipios/${id}?formato=application/vnd.geo%2Bjson&qualidade=intermediaria`,
    );
    const rings: Ring[] = outline.features.flatMap((f) =>
      f.geometry.type === 'Polygon' ? (f.geometry.coordinates as Ring[]) : (f.geometry.coordinates.flat() as Ring[]),
    );
    const bounds = ringsBounds(rings);
    if (!bounds) throw new Error('Contorno vazio');
    return { outline, bounds };
  })();
  shapeCache.set(id, job);
  job.catch(() => shapeCache.delete(id));
  return job;
}

/** Para buscar sem se importar com acentos e maiúsculas. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
