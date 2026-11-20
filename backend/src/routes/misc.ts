import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { env } from '../lib/env';
import { HttpError, notFound } from '../lib/errors';
import { computeStatus } from '../lib/fertilization';
import { currentUser, requireAuth, requireRole } from '../middleware/auth';

const { nucleos, users, plants, fertilizations, bugReports } = schema;

/* ---------- Núcleos (público: usado em "Criar conta") ---------- */
export const nucleosRouter = Router();

nucleosRouter.get('/', async (_req, res) => {
  res.json(await db.select({ id: nucleos.id, name: nucleos.name }).from(nucleos).orderBy(asc(nucleos.name)));
});

/* ---------- Preferências ---------- */
export const preferencesRouter = Router();
preferencesRouter.use(requireAuth);

preferencesRouter.get('/', async (req, res) => {
  const me = currentUser(req);
  const user = await db.query.users.findFirst({ where: eq(users.id, me.id), with: { nucleo: true } });
  if (!user) throw notFound('Usuário');
  res.json({ theme: user.theme, fertilizationPeriodMonths: user.nucleo.fertilizationPeriodMonths });
});

/** "Tema": claro ou escuro (por usuário). */
preferencesRouter.put('/theme', async (req, res) => {
  const { theme } = z.object({ theme: z.enum(['CLARO', 'ESCURO']) }).parse(req.body);
  await db.update(users).set({ theme }).where(eq(users.id, currentUser(req).id));
  res.json({ theme });
});

/** "Definir período": 3 a 6 meses, vale para todas as plantas do núcleo. */
preferencesRouter.put('/fertilization-period', async (req, res) => {
  const { months } = z
    .object({ months: z.number().int().min(3, 'Mínimo de 3 meses').max(6, 'Máximo de 6 meses') })
    .parse(req.body);
  await db.update(nucleos).set({ fertilizationPeriodMonths: months }).where(eq(nucleos.id, currentUser(req).nucleoId));
  res.json({ fertilizationPeriodMonths: months });
});

/* ---------- Reportar bug ---------- */
export const bugsRouter = Router();
bugsRouter.use(requireAuth);

bugsRouter.post('/', async (req, res) => {
  const { description } = z
    .object({ description: z.string().trim().min(10, 'Descreva o bug com mais detalhes') })
    .parse(req.body);
  const [bug] = await db.insert(bugReports).values({ description, userId: currentUser(req).id }).returning();
  res.status(201).json(bug);
});

bugsRouter.get('/', requireRole('COORDENADOR_REGIONAL'), async (_req, res) => {
  res.json(
    await db.query.bugReports.findMany({ with: { user: { columns: { name: true } } }, orderBy: [desc(bugReports.createdAt)] }),
  );
});

/* ---------- Dashboard (Home da V2) ---------- */
export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get('/', async (req, res) => {
  const me = currentUser(req);
  const nucleo = await db.query.nucleos.findFirst({ where: eq(nucleos.id, me.nucleoId) });
  if (!nucleo) throw notFound('Núcleo');
  const active = await db.query.plants.findMany({
    where: and(eq(plants.nucleoId, me.nucleoId), eq(plants.status, 'ATIVA')),
    columns: { species: true },
    with: { fertilizations: { columns: { date: true }, orderBy: [desc(fertilizations.date)], limit: 1 } },
  });
  const counts = { ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 };
  for (const p of active) counts[computeStatus(p.fertilizations[0]?.date, nucleo.fertilizationPeriodMonths).status]++;
  const total = active.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  res.json({
    nucleo: { id: nucleo.id, name: nucleo.name },
    totalPlants: total,
    speciesCount: new Set(active.map((p) => p.species.trim().toLowerCase())).size,
    fertilized: { count: counts.ADUBADA, percent: pct(counts.ADUBADA) },
    near: { count: counts.PROXIMA, percent: pct(counts.PROXIMA) },
    notFertilized: { count: counts.NAO_ADUBADA, percent: pct(counts.NAO_ADUBADA) },
  });
});

/* ---------- Upload de imagens (foto da planta / avatar) ---------- */
export const uploadsRouter = Router();
uploadsRouter.use(requireAuth);

fs.mkdirSync(env.uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: env.uploadDir,
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname) || '.jpg'}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith('image/')),
});

uploadsRouter.post('/', upload.single('file'), (req, res) => {
  if (!req.file) throw new HttpError(400, 'Envie uma imagem no campo "file"');
  res.status(201).json({ url: `${env.publicUrl}/uploads/${req.file.filename}` });
});
