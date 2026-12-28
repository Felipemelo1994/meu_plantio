import { Router, type Request } from 'express';
import { z } from 'zod';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../db';
import { HttpError, notFound } from '../lib/errors';
import {
  DEFAULT_TIME_ZONE,
  isValidTimeZone,
  plantDetailStats,
  plantRow,
  summarizeNucleo,
  summarizeOverview,
} from '../lib/stats';
import { canSeeNucleo, compareRegions, scopeOf, visibleNucleoIds } from '../lib/scope';
import { currentUser, requireAuth } from '../middleware/auth';
import { publicRegion } from './regions';

const { nucleos, plants, fertilizations, regions, plantios } = schema;

/** Áreas desenhadas no mapa: a do núcleo e as dos plantios dele. */
async function areasOf(nucleoIds: string[] | null) {
  const none = ['00000000-0000-0000-0000-000000000000'];
  const [nucleoRows, plantioRows] = await Promise.all([
    db.query.nucleos.findMany({
      where: nucleoIds ? inArray(nucleos.id, nucleoIds.length ? nucleoIds : none) : undefined,
      columns: { id: true, name: true, area: true },
    }),
    db.query.plantios.findMany({
      where: nucleoIds ? inArray(plantios.nucleoId, nucleoIds.length ? nucleoIds : none) : undefined,
      orderBy: [asc(plantios.name)],
    }),
  ]);
  return [
    ...nucleoRows
      .filter((n) => n.area)
      .map((n) => ({ id: n.id, kind: 'nucleo' as const, nucleoId: n.id, name: n.name, area: n.area! })),
    ...plantioRows.map((p) => ({ id: p.id, kind: 'plantio' as const, nucleoId: p.nucleoId, name: p.name, area: p.area })),
  ];
}

/**
 * Estatísticas para o dashboard web (somente leitura).
 * O Coordenador Geral acompanha todas as regiões; o Regional, os núcleos da região dele; o Monitor, só o seu núcleo.
 */
export const statsRouter = Router();
statsRouter.use(requireAuth);


const periodQuery = z.object({
  months: z.coerce.number().int().min(1, 'Período mínimo de 1 mês').max(24, 'Período máximo de 24 meses').default(12),
  /** Fuso do navegador: define em que mês cada adubamento cai. */
  tz: z.string().refine(isValidTimeZone, 'Fuso horário inválido').default(DEFAULT_TIME_ZONE),
});

function periodOf(req: Request) {
  const { months, tz } = periodQuery.parse(req.query);
  return { months, timeZone: tz, now: new Date() };
}

/**
 * Visão geral: totais e uma linha por núcleo visível. `?region=<id>` filtra uma região
 * (o Coordenador Geral escolhe qualquer uma; os demais já estão presos à própria).
 */
statsRouter.get('/overview', async (req, res) => {
  const me = currentUser(req);
  const period = periodOf(req);
  const scope = await scopeOf(me);
  const regionFilter = typeof req.query.region === 'string' && req.query.region ? req.query.region : null;
  let ids = await visibleNucleoIds(scope);
  const visibleNucleos = await db.query.nucleos.findMany({
    where: ids ? inArray(nucleos.id, ids.length ? ids : ['00000000-0000-0000-0000-000000000000']) : undefined,
    columns: { id: true, regionId: true },
  });
  const regionIds = [...new Set(visibleNucleos.map((n) => n.regionId))];
  const regionRows = await db.query.regions.findMany({
    where: scope.kind === 'all' ? undefined : inArray(regions.id, regionIds.length ? regionIds : ['00000000-0000-0000-0000-000000000000']),
    orderBy: [asc(regions.number)],
  });
  const selected = regionFilter ? regionRows.find((r) => r.id === regionFilter) : undefined;
  if (regionFilter && !selected) throw notFound('Região');
  if (selected) ids = visibleNucleos.filter((n) => n.regionId === selected.id).map((n) => n.id);
  const regionOf = new Map(visibleNucleos.map((n) => [n.id, n.regionId]));
  const where = (col: typeof nucleos.id | typeof plants.nucleoId) =>
    ids ? inArray(col, ids.length ? ids : ['00000000-0000-0000-0000-000000000000']) : undefined;

  const [nucleoRows, plantRows] = await Promise.all([
    db.query.nucleos.findMany({ where: where(nucleos.id), orderBy: [asc(nucleos.name)] }),
    db.query.plants.findMany({
      where: where(plants.nucleoId),
      columns: { id: true, nucleoId: true, species: true, status: true, plantedAt: true, latitude: true, longitude: true },
      with: { fertilizations: { columns: { date: true } } },
    }),
  ]);
  const summary = summarizeOverview(nucleoRows, plantRows, period);
  res.json({
    ...summary,
    nucleos: summary.nucleos.map((n) => ({ ...n, regionId: regionOf.get(n.id) ?? null })),
    /** Regiões que o usuário pode ver (para o filtro), com os núcleos de cada uma. */
    regions: regionRows.sort(compareRegions).map((r) => ({
      ...publicRegion(r),
      nucleoIds: visibleNucleos.filter((n) => n.regionId === r.id).map((n) => n.id),
    })),
    region: selected ? publicRegion(selected) : null,
    /** Áreas dos núcleos e plantios mostrados. */
    areas: await areasOf(ids),
  });
});

/** Estatísticas de um núcleo (o plantio) com a lista de plantas. */
statsRouter.get('/nucleos/:id', async (req, res) => {
  const me = currentUser(req);
  const period = periodOf(req);
  const nucleo = await db.query.nucleos.findFirst({ where: eq(nucleos.id, req.params.id), with: { region: true } });
  if (!nucleo) throw notFound('Núcleo');
  if (!(await canSeeNucleo(me, nucleo.id))) throw new HttpError(403, 'Você não pode ver as estatísticas deste núcleo');

  const rows = await db.query.plants.findMany({
    where: eq(plants.nucleoId, nucleo.id),
    columns: {
      id: true,
      species: true,
      planterName: true,
      plantedAt: true,
      photoUrl: true,
      latitude: true,
      longitude: true,
      status: true,
      finishedAt: true,
      finishReason: true,
    },
    with: {
      monitor: { columns: { id: true, name: true } },
      plantio: { columns: { id: true, name: true } },
      fertilizations: { columns: { type: true, date: true } },
    },
    orderBy: [desc(plants.plantedAt)],
  });

  res.json({
    nucleo: {
      id: nucleo.id,
      name: nucleo.name,
      fertilizationPeriodMonths: nucleo.fertilizationPeriodMonths,
      region: publicRegion(nucleo.region),
    },
    areas: await areasOf([nucleo.id]),
    ...summarizeNucleo(rows, nucleo.fertilizationPeriodMonths, period),
  });
});

/** Uma planta com o histórico completo de adubamento. */
statsRouter.get('/plants/:id', async (req, res) => {
  const me = currentUser(req);
  const plant = await db.query.plants.findFirst({
    where: eq(plants.id, req.params.id),
    with: {
      nucleo: true,
      monitor: { columns: { id: true, name: true } },
      plantio: { columns: { id: true, name: true } },
      fertilizations: {
        orderBy: [desc(fertilizations.date)],
        with: { registeredBy: { columns: { id: true, name: true } } },
      },
    },
  });
  // Planta de outro núcleo responde 404, como em /plants/:id: não revela que ela existe.
  if (!plant || !(await canSeeNucleo(me, plant.nucleoId))) throw notFound('Planta');

  const now = new Date();
  const periodMonths = plant.nucleo.fertilizationPeriodMonths;
  res.json({
    ...plantRow(plant, periodMonths, now),
    address: plant.address,
    latitude: plant.latitude,
    longitude: plant.longitude,
    finishDescription: plant.finishDescription,
    nucleo: { id: plant.nucleo.id, name: plant.nucleo.name },
    fertilizationPeriodMonths: periodMonths,
    history: plant.fertilizations.map((f) => ({ id: f.id, type: f.type, date: f.date, registeredBy: f.registeredBy })),
    stats: plantDetailStats(plant, periodMonths, now),
  });
});
