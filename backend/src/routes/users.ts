import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { asc, eq, ilike, inArray, or, type SQL } from 'drizzle-orm';
import { db, schema } from '../db';
import { HttpError, notFound } from '../lib/errors';
import { currentUser, requireAuth, requireRole } from '../middleware/auth';

const { users, nucleos } = schema;

export const usersRouter = Router();
usersRouter.use(requireAuth);

type UserRow = typeof users.$inferSelect;
type NucleoRow = typeof nucleos.$inferSelect;

export function publicUser(u: UserRow & { nucleo: NucleoRow }) {
  const { passwordHash: _omit, ...rest } = u;
  return { ...rest, nucleo: { id: u.nucleo.id, name: u.nucleo.name } };
}

export async function findUser(where: SQL) {
  return db.query.users.findFirst({ where, with: { nucleo: true } });
}

const roleSchema = z.enum(['COORDENADOR_REGIONAL', 'MONITOR']);

const createSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  role: roleSchema,
  nucleoId: z.string().uuid('Selecione um núcleo'),
  password: z.string().min(6, 'A senha precisa ter pelo menos 6 caracteres'),
  avatarUrl: z.string().url().nullable().optional(),
});

const updateSchema = createSchema.partial();

/** "Gerenciar Usuários": lista com busca por nome, cargo e núcleo. */
usersRouter.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  let where: SQL | undefined;
  if (q) {
    const conds: SQL[] = [ilike(users.name, `%${q}%`)];
    const matchingNucleos = await db.select({ id: nucleos.id }).from(nucleos).where(ilike(nucleos.name, `%${q}%`));
    if (matchingNucleos.length) conds.push(inArray(users.nucleoId, matchingNucleos.map((n) => n.id)));
    if (/coord/i.test(q)) conds.push(eq(users.role, 'COORDENADOR_REGIONAL'));
    if (/monit/i.test(q)) conds.push(eq(users.role, 'MONITOR'));
    where = or(...conds);
  }
  const list = await db.query.users.findMany({ where, with: { nucleo: true }, orderBy: [asc(users.name)] });
  res.json(list.map(publicUser));
});

usersRouter.get('/:id', async (req, res) => {
  const user = await findUser(eq(users.id, req.params.id));
  if (!user) throw notFound('Usuário');
  res.json(publicUser(user));
});

usersRouter.post('/', requireRole('COORDENADOR_REGIONAL'), async (req, res) => {
  const { password, ...data } = createSchema.parse(req.body);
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
  const isCoord = me.role === 'COORDENADOR_REGIONAL';
  if (!isSelf && !isCoord) throw new HttpError(403, 'Você não tem permissão para esta ação');

  const { password, ...data } = updateSchema.parse(req.body);
  if (!isCoord) {
    delete data.role;
    delete data.nucleoId;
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

usersRouter.delete('/:id', requireRole('COORDENADOR_REGIONAL'), async (req, res) => {
  const id = String(req.params.id);
  if (currentUser(req).id === id) throw new HttpError(400, 'Você não pode remover a si mesmo');
  const deleted = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
  if (!deleted.length) throw notFound('Usuário');
  res.status(204).end();
});
