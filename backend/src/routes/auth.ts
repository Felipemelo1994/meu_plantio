import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { HttpError, notFound } from '../lib/errors';
import { currentUser, requireAuth, signToken } from '../middleware/auth';
import { findUser, publicUser } from './users';

const { users, nucleos } = schema;

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  password: z.string().min(1, 'Informe a senha'),
});

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe o nome'),
    email: z.string().trim().toLowerCase().email('E-mail inválido'),
    nucleoId: z.string().uuid('Selecione um núcleo'),
    password: z.string().min(6, 'A senha precisa ter pelo menos 6 caracteres'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'As senhas não conferem', path: ['confirmPassword'] });

authRouter.post('/login', async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await findUser(eq(users.email, email));
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'E-mail ou senha incorretos');
  }
  res.json({ token: signToken({ id: user.id, role: user.role, nucleoId: user.nucleoId }), user: publicUser(user) });
});

/** "Criar conta": contas criadas pelo app entram como Monitor; o coordenador promove depois. */
authRouter.post('/register', async (req, res) => {
  const data = registerSchema.parse(req.body);
  const nucleo = await db.query.nucleos.findFirst({ where: eq(nucleos.id, data.nucleoId) });
  if (!nucleo) throw new HttpError(400, 'Núcleo inválido');
  const [created] = await db
    .insert(users)
    .values({
      name: data.name,
      email: data.email,
      nucleoId: data.nucleoId,
      role: 'MONITOR',
      passwordHash: await bcrypt.hash(data.password, 10),
    })
    .returning({ id: users.id });
  const user = (await findUser(eq(users.id, created.id)))!;
  res.status(201).json({ token: signToken({ id: user.id, role: user.role, nucleoId: user.nucleoId }), user: publicUser(user) });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await findUser(eq(users.id, currentUser(req).id));
  if (!user) throw notFound('Usuário');
  res.json(publicUser(user));
});
