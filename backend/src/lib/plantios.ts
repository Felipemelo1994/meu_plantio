import { and, asc, eq, inArray, notInArray } from 'drizzle-orm';
import { db, schema } from '../db';
import type { Ring } from '../db/schema';
import { HttpError } from './errors';
import { plantioAt } from './geo';

const { plantios, plants } = schema;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Conn = typeof db | Tx;

export interface PlantioInput {
  /** Sem id, ou com um id que ainda não existe (gerado no celular), = plantio novo. */
  id?: string;
  name: string;
  area: Ring;
}

/** Plantios do núcleo, em ordem de nome. */
export function plantiosOf(nucleoId: string, conn: Conn = db) {
  return conn.query.plantios.findMany({ where: eq(plantios.nucleoId, nucleoId), orderBy: [asc(plantios.name)] });
}

/** Plantio do núcleo que contém o local (para gravar junto com a planta). */
export async function plantioForPoint(nucleoId: string, lat: number | null | undefined, lon: number | null | undefined, conn: Conn = db) {
  if (lat == null || lon == null) return null;
  return plantioAt(await plantiosOf(nucleoId, conn), lat, lon);
}

/** Recalcula o plantio de todas as plantas do núcleo (depois de criar, mudar ou remover plantios). */
export async function reassignPlants(nucleoId: string, conn: Conn) {
  const list = await plantiosOf(nucleoId, conn);
  const rows = await conn
    .select({ id: plants.id, lat: plants.latitude, lon: plants.longitude, plantioId: plants.plantioId })
    .from(plants)
    .where(eq(plants.nucleoId, nucleoId));
  for (const p of rows) {
    const next = plantioAt(list, p.lat, p.lon);
    if (next !== p.plantioId) await conn.update(plants).set({ plantioId: next }).where(eq(plants.id, p.id));
  }
}

/**
 * Deixa os plantios do núcleo iguais à lista: atualiza os que já existem, cria os novos (sem id, ou com o id gerado
 * no celular) e remove os que ficaram de fora (as plantas deles passam para outro plantio que contenha o local, ou
 * ficam sem plantio).
 */
export async function syncPlantios(nucleoId: string, list: PlantioInput[], tx: Tx) {
  const names = list.map((p) => p.name.toLocaleLowerCase('pt-BR'));
  const repeated = names.find((n, i) => names.indexOf(n) !== i);
  if (repeated) throw new HttpError(400, `Há dois plantios com o nome ${list[names.indexOf(repeated)].name}`);

  const ids = list.filter((p) => p.id).map((p) => p.id!);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'Plantio inválido');
  // Um id que já existe precisa ser deste núcleo (não dá para puxar o plantio de outro)
  const existing = ids.length
    ? await tx.select({ id: plantios.id, nucleoId: plantios.nucleoId }).from(plantios).where(inArray(plantios.id, ids))
    : [];
  if (existing.some((p) => p.nucleoId !== nucleoId)) throw new HttpError(400, 'Plantio inválido');
  const own = new Set(existing.map((p) => p.id));
  await tx
    .delete(plantios)
    .where(ids.length ? and(eq(plantios.nucleoId, nucleoId), notInArray(plantios.id, ids)) : eq(plantios.nucleoId, nucleoId));
  for (const p of list) {
    if (p.id && own.has(p.id)) await tx.update(plantios).set({ name: p.name, area: p.area }).where(eq(plantios.id, p.id));
    else await tx.insert(plantios).values({ ...(p.id ? { id: p.id } : {}), nucleoId, name: p.name, area: p.area });
  }
  await reassignPlants(nucleoId, tx);
}
