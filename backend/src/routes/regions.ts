import { Router } from 'express';
import { z } from 'zod';
import { asc, count, eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { BRAZIL } from '../db/schema';
import { HttpError, notFound } from '../lib/errors';
import { ringSchema } from '../lib/geo';
import { plantiosOf, syncPlantios } from '../lib/plantios';
import {
  canSeeNucleo,
  compareRegions,
  isCoordinator,
  isGeneral,
  ownNucleo,
  regionLabel,
  regionOfNucleo,
  scopeOf,
  UFS,
} from '../lib/scope';
import { currentUser, requireAuth, requireRole, type AuthUser } from '../middleware/auth';

const { regions, nucleos, users, plants, plantios } = schema;

type RegionRow = typeof regions.$inferSelect;

/** Região como a API devolve: com o rótulo pronto ("2ª Região", "1ª Região · EUA"). */
export function publicRegion(r: RegionRow) {
  return {
    id: r.id,
    country: r.country,
    number: r.number,
    name: r.name,
    ufs: r.ufs,
    places: r.places,
    label: regionLabel(r.number, r.country),
  };
}

/** Continentes inteiros que uma região de fora do Brasil pode abranger (os países vão pela sigla ISO). */
const CONTINENTS = ['africa', 'america-central', 'america-do-norte', 'america-do-sul', 'asia', 'europa', 'oceania'];

const regionSchema = z.object({
  /** País ou continente (padrão: Brasil). */
  country: z
    .string()
    .trim()
    .min(2, 'Informe o país da região')
    .max(40, 'Nome do país muito longo')
    .transform((v) => (v.toLowerCase() === BRAZIL.toLowerCase() ? BRAZIL : v)),
  number: z.coerce.number().int('Número inválido').min(1, 'O número da região começa em 1').max(99, 'Número muito alto'),
  name: z.string().trim().min(2, 'Informe o nome da região'),
  /** Estados (no Brasil, pelo menos um); repetidos contam uma vez. */
  ufs: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .refine((v) => (UFS as readonly string[]).includes(v), 'Estado inválido'),
    )
    .transform((list) => [...new Set(list)]),
  /** Fora do Brasil: países (sigla ISO) e continentes inteiros; repetidos contam uma vez. */
  places: z
    .array(
      z
        .string()
        .trim()
        .transform((v) => (v.length === 2 ? v.toUpperCase() : v.toLowerCase()))
        .refine((v) => /^[A-Z]{2}$/.test(v) || CONTINENTS.includes(v), 'País ou continente inválido'),
    )
    .max(80, 'Lugares demais (máximo 80)')
    .transform((list) => [...new Set(list)])
    .optional(),
});

/** Os lugares (países e continentes) só valem fora do Brasil; no Brasil a região vai pelos estados. */
const regionPlaces = (country: string, places: string[]) => (country === BRAZIL ? [] : places);

/** No Brasil a região precisa de estados; fora dele, não tem (os estados são brasileiros). */
function regionUfs(country: string, ufs: string[]) {
  if (country !== BRAZIL) return [];
  if (!ufs.length) throw new HttpError(400, 'Selecione pelo menos um estado');
  return ufs;
}

const nucleoSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do núcleo'),
  regionId: z.string().uuid('Selecione uma região'),
  fertilizationPeriodMonths: z.coerce.number().int().min(3, 'Mínimo de 3 meses').max(6, 'Máximo de 6 meses').optional(),
  /** Área do núcleo no mapa: obrigatória ao criar. */
  area: ringSchema('do núcleo').optional(),
  /** Plantios do núcleo (lista completa: os que ficarem de fora são removidos). */
  plantios: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(2, 'Informe o nome do plantio'),
        area: ringSchema('do plantio'),
      }),
    )
    .max(50, 'Plantios demais (máximo 50)')
    .optional(),
});

/** Mensagens claras para nomes e números repetidos (violação de UNIQUE no Postgres). */
function friendlyUnique(e: unknown, message: string): never {
  const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
  if (code === '23505') throw new HttpError(409, message);
  throw e;
}

/* ---------- Regiões ---------- */
export const regionsRouter = Router();
regionsRouter.use(requireAuth);

/** Regiões visíveis com os núcleos de cada uma (e quantas pessoas e plantas ativas cada núcleo tem). */
regionsRouter.get('/', async (req, res) => {
  const scope = await scopeOf(currentUser(req));
  const regionId = scope.kind === 'region' ? scope.regionId : scope.kind === 'nucleo' ? await regionOfNucleo(scope.nucleoId) : undefined;
  const [regionRows, userCounts, plantCounts, plantioPlants] = await Promise.all([
    db.query.regions.findMany({
      where: regionId ? eq(regions.id, regionId) : undefined,
      orderBy: [asc(regions.number)],
      with: { nucleos: { orderBy: [asc(nucleos.name)], with: { plantios: { orderBy: [asc(plantios.name)] } } } },
    }),
    db.select({ nucleoId: users.nucleoId, n: count() }).from(users).groupBy(users.nucleoId),
    db.select({ nucleoId: plants.nucleoId, n: count() }).from(plants).where(eq(plants.status, 'ATIVA')).groupBy(plants.nucleoId),
    db.select({ plantioId: plants.plantioId, n: count() }).from(plants).where(eq(plants.status, 'ATIVA')).groupBy(plants.plantioId),
  ]);
  const usersBy = new Map(userCounts.map((r) => [r.nucleoId, r.n]));
  const plantsBy = new Map(plantCounts.map((r) => [r.nucleoId, r.n]));
  const perPlantio = new Map(plantioPlants.map((r) => [r.plantioId, r.n]));
  res.json(
    regionRows.sort(compareRegions).map((r) => ({
      ...publicRegion(r),
      nucleos: r.nucleos
        // O monitor vê a própria região, mas só o próprio núcleo dentro dela
        .filter((n) => scope.kind !== 'nucleo' || n.id === scope.nucleoId)
        .map((n) => ({
          id: n.id,
          name: n.name,
          fertilizationPeriodMonths: n.fertilizationPeriodMonths,
          users: usersBy.get(n.id) ?? 0,
          activePlants: plantsBy.get(n.id) ?? 0,
          area: n.area ?? null,
          plantios: n.plantios.map((p) => ({ id: p.id, name: p.name, area: p.area, activePlants: perPlantio.get(p.id) ?? 0 })),
        })),
    })),
  );
});

/** Id gerado no celular: o app cria sem internet e envia depois com o mesmo id. */
const clientId = z.object({ id: z.string().uuid().optional() });

regionsRouter.post('/', requireRole('COORDENADOR_GERAL'), async (req, res) => {
  const data = regionSchema.partial({ country: true }).merge(clientId).parse(req.body);
  const country = data.country ?? BRAZIL;
  const [created] = await db
    .insert(regions)
    .values({ ...data, country, ufs: regionUfs(country, data.ufs), places: regionPlaces(country, data.places ?? []) })
    .returning()
    .catch((e) => friendlyUnique(e, `Já existe a ${regionLabel(data.number, country)}`));
  res.status(201).json({ ...publicRegion(created), nucleos: [] });
});

regionsRouter.patch('/:id', requireRole('COORDENADOR_GERAL'), async (req, res) => {
  const data = regionSchema.partial().parse(req.body);
  if (!Object.keys(data).length) throw new HttpError(400, 'Nada para alterar');
  const current = await db.query.regions.findFirst({ where: eq(regions.id, String(req.params.id)) });
  if (!current) throw notFound('Região');
  const country = data.country ?? current.country;
  const number = data.number ?? current.number;
  const ufs = data.country !== undefined || data.ufs !== undefined ? regionUfs(country, data.ufs ?? current.ufs) : undefined;
  const places =
    data.country !== undefined || data.places !== undefined ? regionPlaces(country, data.places ?? current.places) : undefined;
  const [updated] = await db
    .update(regions)
    .set({ ...data, ...(ufs ? { ufs } : {}), ...(places ? { places } : {}) })
    .where(eq(regions.id, current.id))
    .returning()
    .catch((e) => friendlyUnique(e, `Já existe a ${regionLabel(number, country)}`));
  if (!updated) throw notFound('Região');
  res.json(publicRegion(updated));
});

/** Só remove regiões vazias: os núcleos precisam ser movidos ou removidos antes. */
regionsRouter.delete('/:id', requireRole('COORDENADOR_GERAL'), async (req, res) => {
  const id = String(req.params.id);
  const [{ n }] = await db.select({ n: count() }).from(nucleos).where(eq(nucleos.regionId, id));
  if (n > 0) throw new HttpError(409, 'Mova ou remova os núcleos desta região antes de removê-la');
  const deleted = await db.delete(regions).where(eq(regions.id, id)).returning({ id: regions.id });
  if (!deleted.length) throw notFound('Região');
  res.status(204).end();
});

/* ---------- Núcleos ---------- */
export const nucleosRouter = Router();

/** Lista pública (usada em "Criar conta"): núcleos com a região, agrupáveis por região. */
nucleosRouter.get('/', async (_req, res) => {
  const rows = await db.query.nucleos.findMany({ with: { region: true }, orderBy: [asc(nucleos.name)] });
  rows.sort((a, b) => compareRegions(a.region, b.region) || a.name.localeCompare(b.name, 'pt-BR'));
  res.json(rows.map((n) => ({ id: n.id, name: n.name, region: publicRegion(n.region) })));
});

/** O Coordenador Regional só cria e edita núcleos na própria região; o Geral, em qualquer uma. */
async function assertCanManageRegion(me: AuthUser, regionId: string) {
  if (!isCoordinator(me)) throw new HttpError(403, 'Você não tem permissão para esta ação');
  if (isGeneral(me)) return;
  if ((await regionOfNucleo(ownNucleo(me))) !== regionId) throw new HttpError(403, 'Você só pode gerenciar núcleos da sua região');
}

async function loadNucleo(id: string) {
  const row = await db.query.nucleos.findFirst({ where: eq(nucleos.id, id), with: { region: true } });
  if (!row) throw notFound('Núcleo');
  return row;
}

const nucleoOut = async (n: Awaited<ReturnType<typeof loadNucleo>>) => ({
  id: n.id,
  name: n.name,
  fertilizationPeriodMonths: n.fertilizationPeriodMonths,
  region: publicRegion(n.region),
  area: n.area ?? null,
  plantios: (await plantiosOf(n.id)).map((p) => ({ id: p.id, name: p.name, area: p.area })),
});

nucleosRouter.post('/', requireAuth, async (req, res) => {
  const me = currentUser(req);
  const { plantios: plantioList, ...data } = nucleoSchema.merge(clientId).parse(req.body);
  if (!(await db.query.regions.findFirst({ where: eq(regions.id, data.regionId) }))) throw new HttpError(400, 'Região inválida');
  await assertCanManageRegion(me, data.regionId);
  if (!data.area) throw new HttpError(400, 'Desenhe a área do núcleo no mapa');
  const id = await db
    .transaction(async (tx) => {
      const [created] = await tx.insert(nucleos).values(data).returning({ id: nucleos.id });
      if (plantioList?.length) await syncPlantios(created.id, plantioList, tx);
      return created.id;
    })
    .catch((e) => friendlyUnique(e, `Já existe um núcleo chamado ${data.name}`));
  res.status(201).json(await nucleoOut(await loadNucleo(id)));
});

nucleosRouter.patch('/:id', requireAuth, async (req, res) => {
  const me = currentUser(req);
  const current = await loadNucleo(String(req.params.id));
  await assertCanManageRegion(me, current.regionId);
  const { plantios: plantioList, ...data } = nucleoSchema.partial().parse(req.body);
  if (data.regionId && data.regionId !== current.regionId) {
    if (!isGeneral(me)) throw new HttpError(403, 'Só o Coordenador Geral muda o núcleo de região');
    if (!(await db.query.regions.findFirst({ where: eq(regions.id, data.regionId) }))) throw new HttpError(400, 'Região inválida');
  }
  if (Object.keys(data).length || plantioList) {
    await db
      .transaction(async (tx) => {
        if (Object.keys(data).length) await tx.update(nucleos).set(data).where(eq(nucleos.id, current.id));
        if (plantioList) await syncPlantios(current.id, plantioList, tx);
      })
      .catch((e) => friendlyUnique(e, `Já existe um núcleo chamado ${data.name}`));
  }
  res.json(await nucleoOut(await loadNucleo(current.id)));
});

/** Só remove núcleos sem pessoas e sem plantas (nada se perde por engano). */
nucleosRouter.delete('/:id', requireAuth, async (req, res) => {
  const me = currentUser(req);
  const current = await loadNucleo(String(req.params.id));
  await assertCanManageRegion(me, current.regionId);
  if (!(await canSeeNucleo(me, current.id))) throw notFound('Núcleo');
  const [[{ u }], [{ p }]] = await Promise.all([
    db.select({ u: count() }).from(users).where(eq(users.nucleoId, current.id)),
    db.select({ p: count() }).from(plants).where(eq(plants.nucleoId, current.id)),
  ]);
  if (u > 0 || p > 0) throw new HttpError(409, 'Este núcleo ainda tem pessoas ou plantas: mova ou remova antes');
  await db.delete(nucleos).where(eq(nucleos.id, current.id));
  res.status(204).end();
});
