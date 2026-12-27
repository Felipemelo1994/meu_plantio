import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { and, asc, count, desc, eq, ilike, inArray, or, type SQL } from 'drizzle-orm';
import { db, schema } from '../db';
import { HttpError, notFound } from '../lib/errors';
import { computeStatus } from '../lib/fertilization';
import { isGeneral, ownNucleo, regionOfNucleo, visibleNucleoIds } from '../lib/scope';
import { currentUser, requireAuth, requireRole, type AuthUser } from '../middleware/auth';
import { publicRegion } from './regions';

const { users, nucleos, plants, fertilizations, regions } = schema;

export const usersRouter = Router();
usersRouter.use(requireAuth);

type UserRow = typeof users.$inferSelect;
type NucleoRow = typeof nucleos.$inferSelect;
type RegionRow = typeof regions.$inferSelect;

/** Usuário sem a senha. `nucleo` é nulo para o Coordenador Geral sem núcleo. */
export function publicUser(u: UserRow & { nucleo: (NucleoRow & { region: RegionRow }) | null }) {
  const { passwordHash: _omit, syncSeq: _seq, ...rest } = u;
  return { ...rest, nucleo: u.nucleo ? { id: u.nucleo.id, name: u.nucleo.name, region: publicRegion(u.nucleo.region) } : null };
}

export async function findUser(where: SQL) {
  return db.query.users.findFirst({ where, with: { nucleo: { with: { region: true } } } });
}

const roleSchema = z.enum(['COORDENADOR_GERAL', 'COORDENADOR_REGIONAL', 'MONITOR']);

/**
 * O Coordenador Regional só gerencia pessoas de núcleos da própria região e não cria Coordenador Geral;
 * o Geral gerencia todos.
 */
async function assertCanManage(me: AuthUser, target: { nucleoId?: string | null; role?: string }) {
  if (isGeneral(me)) return;
  if (target.role === 'COORDENADOR_GERAL') throw new HttpError(403, 'Só o Coordenador Geral define esse cargo');
  if (target.nucleoId && (await regionOfNucleo(target.nucleoId).catch(() => null)) !== (await regionOfNucleo(ownNucleo(me)))) {
    throw new HttpError(403, 'Você só pode gerenciar pessoas da sua região');
  }
}

const userFields = z.object({
  name: z.string().trim().min(2, 'Informe o nome'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  role: roleSchema,
  /** Só o Coordenador Geral pode ficar sem núcleo. */
  nucleoId: z.string().uuid('Selecione um núcleo').nullable(),
  password: z.string().min(6, 'A senha precisa ter pelo menos 6 caracteres'),
  avatarUrl: z.string().url().nullable().optional(),
});

/** Monitor e Coordenador Regional precisam de núcleo; o Geral pode ficar sem. */
function assertHasNucleo(role: string, nucleoId: string | null | undefined) {
  if (role !== 'COORDENADOR_GERAL' && !nucleoId) throw new HttpError(400, 'Selecione um núcleo');
}

const createSchema = userFields.extend({ nucleoId: userFields.shape.nucleoId.optional() });
const updateSchema = userFields.partial();

/** "Gerenciar Usuários": lista com busca por nome, cargo e núcleo (o Geral vê todos; os demais, a própria região). */
usersRouter.get('/', async (req, res) => {
  const me = currentUser(req);
  const q = String(req.query.q ?? '').trim();
  let where: SQL | undefined;
  if (!isGeneral(me)) {
    const ids = await visibleNucleoIds({ kind: 'region', regionId: await regionOfNucleo(ownNucleo(me)) });
    where = inArray(users.nucleoId, ids ?? []);
  }
  if (q) {
    const conds: SQL[] = [ilike(users.name, `%${q}%`)];
    const matchingNucleos = await db.select({ id: nucleos.id }).from(nucleos).where(ilike(nucleos.name, `%${q}%`));
    if (matchingNucleos.length) conds.push(inArray(users.nucleoId, matchingNucleos.map((n) => n.id)));
    if (/coord|geral|regional/i.test(q)) conds.push(inArray(users.role, ['COORDENADOR_GERAL', 'COORDENADOR_REGIONAL']));
    if (/monit/i.test(q)) conds.push(eq(users.role, 'MONITOR'));
    where = and(where, or(...conds));
  }
  const list = await db.query.users.findMany({ where, with: { nucleo: { with: { region: true } } }, orderBy: [asc(users.name)] });
  res.json(list.map(publicUser));
});

usersRouter.get('/:id', async (req, res) => {
  const user = await findUser(eq(users.id, req.params.id));
  if (!user) throw notFound('Usuário');
  res.json(publicUser(user));
});

const DAY = 24 * 60 * 60 * 1000;
/** Semanas mostradas na atividade do perfil. */
const WEEKS = 8;

/** Início (segunda-feira, 0h UTC) da semana de `d`. */
function weekStart(d: Date) {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
}

/**
 * Estatísticas do perfil: plantas que o usuário plantou (cadastrou ou acompanha como monitor), quantas ele adubou,
 * como estão as dele e a atividade (plantios e adubações) das últimas 8 semanas.
 */
usersRouter.get('/:id/stats', async (req, res) => {
  const id = String(req.params.id);
  const user = await findUser(eq(users.id, id));
  if (!user) throw notFound('Usuário');

  const mine = await db.query.plants.findMany({
    where: or(eq(plants.createdById, id), eq(plants.monitorId, id)),
    with: { nucleo: true, fertilizations: { orderBy: [desc(fertilizations.date)] } },
  });
  const done = await db
    .select({ plantId: fertilizations.plantId, date: fertilizations.date })
    .from(fertilizations)
    .where(eq(fertilizations.registeredById, id));
  const [{ value: nucleoPlants }] = user.nucleoId
    ? await db
        .select({ value: count() })
        .from(plants)
        .where(and(eq(plants.nucleoId, user.nucleoId), eq(plants.status, 'ATIVA')))
    : [{ value: 0 }];

  const active = mine.filter((p) => p.status === 'ATIVA');
  const upToDate = active.filter(
    (p) => computeStatus(p.fertilizations[0]?.date ?? null, p.nucleo.fertilizationPeriodMonths).status === 'ADUBADA',
  ).length;

  // Espécies (sem diferenciar maiúsculas) e a mais plantada
  const bySpecies = new Map<string, { name: string; n: number }>();
  for (const p of mine) {
    const key = p.species.trim().toLowerCase();
    const cur = bySpecies.get(key) ?? { name: p.species.trim(), n: 0 };
    cur.n++;
    bySpecies.set(key, cur);
  }
  const top = [...bySpecies.values()].sort((a, b) => b.n - a.n)[0] ?? null;

  // Atividade por semana (plantios e adubações) e o dia da semana com mais atividade
  const first = new Date(weekStart(new Date()).getTime() - (WEEKS - 1) * 7 * DAY);
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({
    start: new Date(first.getTime() + i * 7 * DAY).toISOString(),
    planted: 0,
    fertilized: 0,
  }));
  const weekdays = Array<number>(7).fill(0);
  const track = (date: Date, kind: 'planted' | 'fertilized') => {
    weekdays[date.getUTCDay()]++;
    const i = Math.floor((date.getTime() - first.getTime()) / (7 * DAY));
    if (i >= 0 && i < WEEKS) weeks[i][kind]++;
  };
  mine.forEach((p) => track(p.plantedAt, 'planted'));
  done.forEach((f) => track(f.date, 'fertilized'));
  const busiest = Math.max(...weekdays);
  const recent = weeks.reduce((sum, w) => sum + w.planted + w.fertilized, 0);

  res.json({
    joinedAt: user.createdAt,
    planted: mine.length,
    active: active.length,
    upToDate,
    fertilizedPlants: new Set(done.map((f) => f.plantId)).size,
    fertilizations: done.length,
    species: bySpecies.size,
    nucleoPlants,
    topSpecies: top?.name ?? null,
    bestWeekday: busiest > 0 ? weekdays.indexOf(busiest) : null,
    perWeek: Math.round((recent / WEEKS) * 10) / 10,
    weeks,
  });
});

usersRouter.post('/', requireRole('COORDENADOR_GERAL', 'COORDENADOR_REGIONAL'), async (req, res) => {
  const { password, ...data } = createSchema.parse(req.body);
  assertHasNucleo(data.role, data.nucleoId);
  await assertCanManage(currentUser(req), data);
  const [created] = await db
    .insert(users)
    .values({ ...data, passwordHash: await bcrypt.hash(password, 10) })
    .returning({ id: users.id });
  res.status(201).json(publicUser((await findUser(eq(users.id, created.id)))!));
});

/** Editar usuário: o próprio usuário edita seus dados; só o coordenador muda cargo/núcleo ou edita outros. */
usersRouter.patch('/:id', async (req, res) => {
  const me = currentUser(req);
  const isSelf = me.id === req.params.id;
  const isCoord = me.role === 'COORDENADOR_GERAL' || me.role === 'COORDENADOR_REGIONAL';
  if (!isSelf && !isCoord) throw new HttpError(403, 'Você não tem permissão para esta ação');

  const { password, ...data } = updateSchema.parse(req.body);
  if (!isCoord) {
    delete data.role;
    delete data.nucleoId;
  } else {
    const target = await db.query.users.findFirst({ where: eq(users.id, String(req.params.id)), columns: { nucleoId: true, role: true } });
    if (!target) throw notFound('Usuário');
    if (!isSelf) await assertCanManage(me, target);
    // Mudar o cargo ou o núcleo também precisa caber na permissão (ex.: Regional não promove a Geral)
    await assertCanManage(me, { nucleoId: data.nucleoId, role: data.role === target.role ? undefined : data.role });
    assertHasNucleo(data.role ?? target.role, data.nucleoId !== undefined ? data.nucleoId : target.nucleoId);
  }
  const patch = { ...data, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) };
  if (Object.keys(patch).length) {
    const updated = await db.update(users).set(patch).where(eq(users.id, req.params.id)).returning({ id: users.id });
    if (!updated.length) throw notFound('Usuário');
  }
  const user = await findUser(eq(users.id, req.params.id));
  if (!user) throw notFound('Usuário');
  res.json(publicUser(user));
});

usersRouter.delete('/:id', requireRole('COORDENADOR_GERAL', 'COORDENADOR_REGIONAL'), async (req, res) => {
  const id = String(req.params.id);
  const me = currentUser(req);
  if (me.id === id) throw new HttpError(400, 'Você não pode remover a si mesmo');
  const target = await db.query.users.findFirst({ where: eq(users.id, id), columns: { nucleoId: true, role: true } });
  if (!target) throw notFound('Usuário');
  await assertCanManage(me, target);
  const deleted = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
  if (!deleted.length) throw notFound('Usuário');
  res.status(204).end();
});
