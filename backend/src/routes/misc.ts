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
import { ownNucleo } from '../lib/scope';
import { currentUser, requireAuth, requireRole } from '../middleware/auth';

const { nucleos, users, plants, fertilizations, bugReports } = schema;

/* ---------- Preferências ---------- */
export const preferencesRouter = Router();
preferencesRouter.use(requireAuth);

preferencesRouter.get('/', async (req, res) => {
  const me = currentUser(req);
  const user = await db.query.users.findFirst({ where: eq(users.id, me.id), with: { nucleo: true } });
  if (!user) throw notFound('Usuário');
  res.json({ theme: user.theme, fertilizationPeriodMonths: user.nucleo?.fertilizationPeriodMonths ?? 3 });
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
  await db.update(nucleos).set({ fertilizationPeriodMonths: months }).where(eq(nucleos.id, ownNucleo(currentUser(req))));
  res.json({ fertilizationPeriodMonths: months });
});

/* ---------- Reportar bug ---------- */
export const bugsRouter = Router();
bugsRouter.use(requireAuth);

bugsRouter.post('/', async (req, res) => {
  const { id, description } = z
    .object({ id: z.string().uuid().optional(), description: z.string().trim().min(10, 'Descreva o bug com mais detalhes') })
    .parse(req.body);
  const [bug] = await db
    .insert(bugReports)
    .values({ ...(id ? { id } : {}), description, userId: currentUser(req).id })
    .returning();
  res.status(201).json(bug);
});

bugsRouter.get('/', requireRole('COORDENADOR_GERAL', 'COORDENADOR_REGIONAL'), async (_req, res) => {
  res.json(
    await db.query.bugReports.findMany({ with: { user: { columns: { name: true } } }, orderBy: [desc(bugReports.createdAt)] }),
  );
});

/* ---------- Dashboard (Home da V2) ---------- */
export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get('/', async (req, res) => {
  const nucleoId = ownNucleo(currentUser(req));
  const nucleo = await db.query.nucleos.findFirst({ where: eq(nucleos.id, nucleoId) });
  if (!nucleo) throw notFound('Núcleo');
  const active = await db.query.plants.findMany({
    where: and(eq(plants.nucleoId, nucleoId), eq(plants.status, 'ATIVA')),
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

/**
 * Estatísticas do plantio do núcleo (painel aberto ao tocar no cartão de adubamento): totais, status, plantas
 * atrasadas e as que vencem logo, os últimos 6 meses, espécies, quem mais plantou e quem mais adubou.
 */
dashboardRouter.get('/stats', async (req, res) => {
  const nucleoId = ownNucleo(currentUser(req));
  const nucleo = await db.query.nucleos.findFirst({ where: eq(nucleos.id, nucleoId) });
  if (!nucleo) throw notFound('Núcleo');
  const all = await db.query.plants.findMany({
    where: eq(plants.nucleoId, nucleoId),
    columns: { id: true, species: true, planterName: true, plantedAt: true, photoUrl: true, latitude: true, status: true, finishReason: true },
    with: { fertilizations: { columns: { date: true, registeredById: true }, orderBy: [desc(fertilizations.date)] } },
  });
  const members = await db.query.users.findMany({
    where: eq(users.nucleoId, nucleoId),
    columns: { id: true, name: true, avatarUrl: true, role: true },
  });

  const now = new Date();
  const DAY = 24 * 60 * 60 * 1000;
  const period = nucleo.fertilizationPeriodMonths;
  const active = all.filter((p) => p.status === 'ATIVA');
  const counts = { ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 };
  const overdue: { id: string; species: string; photoUrl: string | null; days: number | null }[] = [];
  const upcoming: { id: string; species: string; photoUrl: string | null; days: number }[] = [];
  for (const p of active) {
    const { status, nextDueAt } = computeStatus(p.fertilizations[0]?.date, period, now);
    counts[status]++;
    const base = { id: p.id, species: p.species, photoUrl: p.photoUrl };
    if (status === 'NAO_ADUBADA') overdue.push({ ...base, days: nextDueAt ? Math.floor((now.getTime() - nextDueAt.getTime()) / DAY) : null });
    // Vencem nos próximos 30 dias
    else if (nextDueAt && nextDueAt.getTime() - now.getTime() <= 30 * DAY)
      upcoming.push({ ...base, days: Math.ceil((nextDueAt.getTime() - now.getTime()) / DAY) });
  }
  // Nunca adubadas primeiro, depois as mais atrasadas
  overdue.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity));
  upcoming.sort((a, b) => a.days - b.days);

  const ferts = all.flatMap((p) => p.fertilizations);
  const total = active.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

  // Últimos 6 meses (o atual por último): plantios e adubações em cada um
  const months = Array.from({ length: 6 }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const inMonth = (d: Date) => d >= start && d < end;
    return {
      start: start.toISOString(),
      planted: all.filter((p) => inMonth(p.plantedAt)).length,
      fertilized: ferts.filter((f) => inMonth(f.date)).length,
    };
  });

  const tally = <T,>(items: T[], key: (t: T) => string | null | undefined) => {
    const m = new Map<string, number>();
    for (const it of items) {
      const k = key(it)?.trim();
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  };
  const species = tally(active, (p) => p.species);
  const byFert = new Map(tally(ferts, (f) => f.registeredById).map((t) => [t.name, t.count]));
  const ages = active.map((p) => (now.getTime() - p.plantedAt.getTime()) / DAY);

  res.json({
    nucleo: { id: nucleo.id, name: nucleo.name, periodMonths: period },
    total: all.length,
    active: total,
    finished: all.length - total,
    species: species.length,
    members: members.length,
    withLocation: active.filter((p) => p.latitude != null).length,
    withPhoto: active.filter((p) => p.photoUrl).length,
    fertilized: { count: counts.ADUBADA, percent: pct(counts.ADUBADA) },
    near: { count: counts.PROXIMA, percent: pct(counts.PROXIMA) },
    notFertilized: { count: counts.NAO_ADUBADA, percent: pct(counts.NAO_ADUBADA) },
    neverFertilized: active.filter((p) => !p.fertilizations.length).length,
    fertilizations: ferts.length,
    last30: ferts.filter((f) => now.getTime() - f.date.getTime() <= 30 * DAY).length,
    avgAgeDays: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : 0,
    overdue: overdue.slice(0, 5),
    overdueTotal: overdue.length,
    upcoming: upcoming.slice(0, 5),
    upcomingTotal: upcoming.length,
    months,
    topSpecies: species.slice(0, 5),
    topPlanters: tally(all, (p) => p.planterName).slice(0, 5),
    topMonitors: members
      .map((u) => ({ id: u.id, name: u.name, avatarUrl: u.avatarUrl, count: byFert.get(u.id) ?? 0 }))
      .filter((u) => u.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    finishReasons: tally(all.filter((p) => p.status === 'FINALIZADA'), (p) => p.finishReason).slice(0, 4),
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
