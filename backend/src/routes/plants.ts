import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, ilike, type SQL } from 'drizzle-orm';
import { db, schema } from '../db';
import { HttpError, notFound } from '../lib/errors';
import { computeStatus } from '../lib/fertilization';
import { plantioForPoint } from '../lib/plantios';
import { ownNucleo } from '../lib/scope';
import { currentUser, requireAuth } from '../middleware/auth';

const { plants, fertilizations } = schema;

export const plantsRouter = Router();
plantsRouter.use(requireAuth);

async function loadPlants(where: SQL) {
  return db.query.plants.findMany({
    where,
    with: {
      nucleo: true,
      monitor: { columns: { id: true, name: true } },
      plantio: { columns: { id: true, name: true } },
      fertilizations: { orderBy: [desc(fertilizations.date)] },
    },
    orderBy: [desc(plants.plantedAt)],
  });
}
type LoadedPlant = Awaited<ReturnType<typeof loadPlants>>[number];

export function serializePlant(p: LoadedPlant) {
  const last = p.fertilizations[0]?.date ?? null;
  const { status: fertilizationStatus, nextDueAt } = computeStatus(last, p.nucleo.fertilizationPeriodMonths);
  const { nucleo, syncSeq: _seq, ...rest } = p;
  return {
    ...rest,
    nucleo: { id: nucleo.id, name: nucleo.name },
    fertilizationPeriodMonths: nucleo.fertilizationPeriodMonths,
    lastFertilizationAt: last,
    nextFertilizationAt: nextDueAt,
    fertilizationStatus,
  };
}

async function getPlantOr404(id: string, nucleoId: string) {
  const [plant] = await loadPlants(and(eq(plants.id, id), eq(plants.nucleoId, nucleoId))!);
  if (!plant) throw notFound('Planta');
  return plant;
}

const plantSchema = z.object({
  /** Id gerado no celular (o app cadastra sem internet e envia depois com o mesmo id). */
  id: z.string().uuid().optional(),
  species: z.string().trim().min(2, 'Informe o nome da espécie'),
  planterName: z.string().trim().min(2, 'Informe o nome do plantador'),
  monitorId: z.string().uuid().nullable().optional(),
  plantedAt: z.coerce.date(),
  photoUrl: z.string().url().nullable().optional(),
  address: z.string().nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  /** Primeiro adubamento informado no cadastro ("Status de adubamento: Adubada"). */
  initialFertilization: z
    .object({ id: z.string().uuid().optional(), type: z.string().trim().min(1).default('Não informado'), date: z.coerce.date().optional() })
    .optional(),
});

/** "Gerenciar Plantio": plantas do núcleo, com busca pelo nome e filtro por status de adubamento. */
plantsRouter.get('/', async (req, res) => {
  const me = currentUser(req);
  const q = String(req.query.q ?? '').trim();
  const conds: SQL[] = [eq(plants.nucleoId, ownNucleo(me))];
  if (req.query.includeFinished !== 'true') conds.push(eq(plants.status, 'ATIVA'));
  if (q) conds.push(ilike(plants.species, `%${q}%`));

  const result = (await loadPlants(and(...conds)!)).map(serializePlant);
  const statusFilter = req.query.fertilizationStatus as string | undefined;
  res.json(statusFilter ? result.filter((p) => p.fertilizationStatus === statusFilter) : result);
});

plantsRouter.get('/:id', async (req, res) => {
  res.json(serializePlant(await getPlantOr404(req.params.id, ownNucleo(currentUser(req)))));
});

plantsRouter.post('/', async (req, res) => {
  const me = currentUser(req);
  const nucleoId = ownNucleo(me);
  const { initialFertilization, ...data } = plantSchema.parse(req.body);
  const id = await db.transaction(async (tx) => {
    const plantioId = await plantioForPoint(nucleoId, data.latitude, data.longitude, tx);
    const [created] = await tx
      .insert(plants)
      .values({ ...data, plantioId, nucleoId, createdById: me.id })
      .returning({ id: plants.id });
    if (initialFertilization) {
      await tx.insert(fertilizations).values({
        ...(initialFertilization.id ? { id: initialFertilization.id } : {}),
        plantId: created.id,
        type: initialFertilization.type,
        date: initialFertilization.date ?? new Date(),
        registeredById: me.id,
      });
    }
    return created.id;
  });
  res.status(201).json(serializePlant(await getPlantOr404(id, nucleoId)));
});

plantsRouter.patch('/:id', async (req, res) => {
  const nucleoId = ownNucleo(currentUser(req));
  const before = await getPlantOr404(req.params.id, nucleoId);
  const { initialFertilization: _ignored, id: _id, ...data } = plantSchema.partial().parse(req.body);
  if (Object.keys(data).length) {
    // Local mudou: a planta pode ter mudado de plantio
    const moved = data.latitude !== undefined || data.longitude !== undefined;
    const plantioId = moved
      ? await plantioForPoint(nucleoId, data.latitude !== undefined ? data.latitude : before.latitude, data.longitude !== undefined ? data.longitude : before.longitude)
      : undefined;
    await db
      .update(plants)
      .set({ ...data, ...(moved ? { plantioId } : {}) })
      .where(eq(plants.id, req.params.id));
  }
  res.json(serializePlant(await getPlantOr404(req.params.id, nucleoId)));
});

/** "Finalizar planta": modal com motivo e descrição opcional (o app manda a hora em que finalizou, mesmo sem internet). */
plantsRouter.post('/:id/finish', async (req, res) => {
  const nucleoId = ownNucleo(currentUser(req));
  await getPlantOr404(req.params.id, nucleoId);
  const body = z
    .object({
      reason: z.string().trim().min(2, 'Informe o motivo'),
      description: z.string().optional(),
      finishedAt: z.coerce.date().optional(),
    })
    .parse(req.body);
  await db
    .update(plants)
    .set({ status: 'FINALIZADA', finishedAt: body.finishedAt ?? new Date(), finishReason: body.reason, finishDescription: body.description })
    .where(eq(plants.id, req.params.id));
  res.json(serializePlant(await getPlantOr404(req.params.id, nucleoId)));
});

/** "Registrar adubamento": se a data não for informada, usa a data atual. */
plantsRouter.post('/:id/fertilizations', async (req, res) => {
  const me = currentUser(req);
  const nucleoId = ownNucleo(me);
  const plant = await getPlantOr404(req.params.id, nucleoId);
  if (plant.status === 'FINALIZADA') throw new HttpError(400, 'Esta planta já foi finalizada');
  const body = z
    .object({
      id: z.string().uuid().optional(),
      type: z.string().trim().min(1, 'Informe o tipo do adubo'),
      date: z.coerce.date().optional(),
    })
    .parse(req.body);
  await db.insert(fertilizations).values({
    ...(body.id ? { id: body.id } : {}),
    plantId: plant.id,
    type: body.type,
    date: body.date ?? new Date(),
    registeredById: me.id,
  });
  res.status(201).json(serializePlant(await getPlantOr404(plant.id, nucleoId)));
});

plantsRouter.delete('/:id', async (req, res) => {
  await getPlantOr404(req.params.id, ownNucleo(currentUser(req)));
  await db.delete(plants).where(eq(plants.id, req.params.id));
  res.status(204).end();
});
