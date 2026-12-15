import { Router } from 'express';
import { z } from 'zod';
import { asc, count, eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { HttpError, notFound } from '../lib/errors';
import { canSeeNucleo, isCoordinator, isGeneral, regionLabel, regionOfNucleo, scopeOf, UFS } from '../lib/scope';
import { currentUser, requireAuth, requireRole, type AuthUser } from '../middleware/auth';

const { regions, nucleos, users, plants } = schema;

type RegionRow = typeof regions.$inferSelect;

/** Região como a API devolve: com o rótulo pronto ("2ª Região"). */
export function publicRegion(r: RegionRow) {
  return { id: r.id, number: r.number, name: r.name, ufs: r.ufs, label: regionLabel(r.number) };
}

const regionSchema = z.object({
  number: z.coerce.number().int('Número inválido').min(1, 'O número da região começa em 1').max(99, 'Número muito alto'),
  name: z.string().trim().min(2, 'Informe o nome da região'),
  /** Um ou mais estados; repetidos contam uma vez. */
  ufs: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .refine((v) => (UFS as readonly string[]).includes(v), 'Estado inválido'),
    )
    .min(1, 'Selecione pelo menos um estado')
    .transform((list) => [...new Set(list)]),
});

const nucleoSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do núcleo'),
  regionId: z.string().uuid('Selecione uma região'),
  fertilizationPeriodMonths: z.coerce.number().int().min(3, 'Mínimo de 3 meses').max(6, 'Máximo de 6 meses').optional(),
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
  const [regionRows, userCounts, plantCounts] = await Promise.all([
    db.query.regions.findMany({
      where: regionId ? eq(regions.id, regionId) : undefined,
      orderBy: [asc(regions.number)],
      with: { nucleos: { orderBy: [asc(nucleos.name)] } },
    }),
    db.select({ nucleoId: users.nucleoId, n: count() }).from(users).groupBy(users.nucleoId),
    db.select({ nucleoId: plants.nucleoId, n: count() }).from(plants).where(eq(plants.status, 'ATIVA')).groupBy(plants.nucleoId),
  ]);
  const usersBy = new Map(userCounts.map((r) => [r.nucleoId, r.n]));
  const plantsBy = new Map(plantCounts.map((r) => [r.nucleoId, r.n]));
  res.json(
    regionRows.map((r) => ({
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
        })),
    })),
  );
});

regionsRouter.post('/', requireRole('COORDENADOR_GERAL'), async (req, res) => {
  const data = regionSchema.parse(req.body);
  const [created] = await db
    .insert(regions)
    .values(data)
    .returning()
    .catch((e) => friendlyUnique(e, `Já existe a ${regionLabel(data.number)}`));
  res.status(201).json({ ...publicRegion(created), nucleos: [] });
});

regionsRouter.patch('/:id', requireRole('COORDENADOR_GERAL'), async (req, res) => {
  const data = regionSchema.partial().parse(req.body);
  if (!Object.keys(data).length) throw new HttpError(400, 'Nada para alterar');
  const [updated] = await db
    .update(regions)
    .set(data)
    .where(eq(regions.id, String(req.params.id)))
    .returning()
    .catch((e) => friendlyUnique(e, `Já existe a ${regionLabel(data.number ?? 0)}`));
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
  rows.sort((a, b) => a.region.number - b.region.number || a.name.localeCompare(b.name, 'pt-BR'));
  res.json(rows.map((n) => ({ id: n.id, name: n.name, region: publicRegion(n.region) })));
});

/** O Coordenador Regional só cria e edita núcleos na própria região; o Geral, em qualquer uma. */
async function assertCanManageRegion(me: AuthUser, regionId: string) {
  if (!isCoordinator(me)) throw new HttpError(403, 'Você não tem permissão para esta ação');
  if (isGeneral(me)) return;
  if ((await regionOfNucleo(me.nucleoId)) !== regionId) throw new HttpError(403, 'Você só pode gerenciar núcleos da sua região');
}

async function loadNucleo(id: string) {
  const row = await db.query.nucleos.findFirst({ where: eq(nucleos.id, id), with: { region: true } });
  if (!row) throw notFound('Núcleo');
  return row;
}

const nucleoOut = (n: Awaited<ReturnType<typeof loadNucleo>>) => ({
  id: n.id,
  name: n.name,
  fertilizationPeriodMonths: n.fertilizationPeriodMonths,
  region: publicRegion(n.region),
});

nucleosRouter.post('/', requireAuth, async (req, res) => {
  const me = currentUser(req);
  const data = nucleoSchema.parse(req.body);
  if (!(await db.query.regions.findFirst({ where: eq(regions.id, data.regionId) }))) throw new HttpError(400, 'Região inválida');
  await assertCanManageRegion(me, data.regionId);
  const [created] = await db
    .insert(nucleos)
    .values(data)
    .returning({ id: nucleos.id })
    .catch((e) => friendlyUnique(e, `Já existe um núcleo chamado ${data.name}`));
  res.status(201).json(nucleoOut(await loadNucleo(created.id)));
});

nucleosRouter.patch('/:id', requireAuth, async (req, res) => {
  const me = currentUser(req);
  const current = await loadNucleo(String(req.params.id));
  await assertCanManageRegion(me, current.regionId);
  const data = nucleoSchema.partial().parse(req.body);
  if (data.regionId && data.regionId !== current.regionId) {
    if (!isGeneral(me)) throw new HttpError(403, 'Só o Coordenador Geral muda o núcleo de região');
    if (!(await db.query.regions.findFirst({ where: eq(regions.id, data.regionId) }))) throw new HttpError(400, 'Região inválida');
  }
  if (Object.keys(data).length) {
    await db
      .update(nucleos)
      .set(data)
      .where(eq(nucleos.id, current.id))
      .catch((e) => friendlyUnique(e, `Já existe um núcleo chamado ${data.name}`));
  }
  res.json(nucleoOut(await loadNucleo(current.id)));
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
