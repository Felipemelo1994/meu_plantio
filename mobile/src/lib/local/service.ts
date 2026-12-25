import bcrypt from 'bcryptjs';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import type {
  Dashboard,
  FertilizationStatus,
  MapArea,
  Nucleo,
  NucleoInput,
  NucleoStats,
  Plant,
  PlantInput,
  Region,
  RegionWithNucleos,
  Ring,
  Role,
  User,
  UserStats,
} from '../api';
import { insideRing } from '../geo';
import { getDb, photosDir } from './db';
import { ApiError, friendlySqlError, notFound } from './errors';

/**
 * Tudo o que o servidor fazia, agora no próprio celular: as mesmas regras de permissão (Coordenador Geral,
 * Regional e Monitor), validações e cálculos de adubamento e estatísticas, gravando no SQLite local.
 */

/* ---------- Sessão ---------- */
let sessionUserId: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setSession(userId: string | null) {
  sessionUserId = userId;
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

type Me = { id: string; role: Role; nucleoId: string };

/** Usuário logado, lido do banco a cada chamada (mudanças de cargo valem na hora). */
async function current(): Promise<Me> {
  const db = await getDb();
  const row = sessionUserId
    ? await db.getFirstAsync<{ id: string; role: Role; nucleo_id: string }>(
        'SELECT id, role, nucleo_id FROM users WHERE id = ?',
        sessionUserId,
      )
    : null;
  if (!row) {
    if (sessionUserId) onUnauthorized?.();
    throw new ApiError(401, 'Sua sessão expirou. Entre novamente.');
  }
  return { id: row.id, role: row.role, nucleoId: row.nucleo_id };
}

const isGeneral = (u: Me) => u.role === 'COORDENADOR_GERAL';
const isCoordinator = (u: Me) => u.role === 'COORDENADOR_GERAL' || u.role === 'COORDENADOR_REGIONAL';

function requireRole(me: Me, ...roles: Role[]) {
  if (!roles.includes(me.role)) throw new ApiError(403, 'Você não tem permissão para esta ação');
}

/* ---------- Validação ---------- */
const UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
];
const ROLES: Role[] = ['COORDENADOR_GERAL', 'COORDENADOR_REGIONAL', 'MONITOR'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bad = (message: string) => new ApiError(400, message);

function text(v: unknown, min: number, message: string) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) throw bad(message);
  return s;
}
function email(v: unknown) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!EMAIL.test(s)) throw bad('E-mail inválido');
  return s;
}
function password(v: unknown) {
  if (typeof v !== 'string' || v.length < 6) throw bad('A senha precisa ter pelo menos 6 caracteres');
  return v;
}
function role(v: unknown): Role {
  if (!ROLES.includes(v as Role)) throw bad('Cargo inválido');
  return v as Role;
}
function date(v: unknown, message = 'Data inválida') {
  const d = new Date(v as string);
  if (v == null || Number.isNaN(d.getTime())) throw bad(message);
  return d.toISOString();
}
function months(v: unknown) {
  const n = Number(v);
  if (!Number.isInteger(n)) throw bad('Período inválido');
  if (n < 3) throw bad('Mínimo de 3 meses');
  if (n > 6) throw bad('Máximo de 6 meses');
  return n;
}
function ufList(v: unknown) {
  if (!Array.isArray(v) || !v.length) throw bad('Selecione pelo menos um estado');
  const list = v.map((u) => String(u).trim().toUpperCase());
  if (list.some((u) => !UFS.includes(u))) throw bad('Estado inválido');
  return [...new Set(list)];
}
/** Contorno desenhado no mapa: 3 a 300 pontos [longitude, latitude]; o fechamento repetido sai. */
function ring(v: unknown, label: string): Ring {
  if (!Array.isArray(v)) throw bad(`Desenhe a área ${label} no mapa`);
  const pts = v.map((p) => {
    const [lon, lat] = Array.isArray(p) ? p.map(Number) : [NaN, NaN];
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) throw bad(`Área ${label} inválida`);
    return [lon, lat] as [number, number];
  });
  const [first, last] = [pts[0], pts[pts.length - 1]];
  if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts.pop();
  if (pts.length < 3) throw bad(`A área ${label} precisa de pelo menos 3 pontos`);
  if (pts.length > 300) throw bad(`A área ${label} tem pontos demais (máximo 300)`);
  return pts;
}

function coord(v: unknown, limit: number) {
  if (v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > limit) throw bad('Localização inválida');
  return n;
}

/* ---------- Senhas ---------- */
/** Senhas novas: SHA-256 com sal aleatório ("sha256$sal$hash"). As copiadas do servidor vêm em bcrypt. */
async function hashPassword(pw: string) {
  const salt = Array.from(Crypto.getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + pw);
  return `sha256$${salt}$${digest}`;
}

async function checkPassword(pw: string, stored: string) {
  if (stored.startsWith('sha256$')) {
    const [, salt, digest] = stored.split('$');
    return (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + pw)) === digest;
  }
  return bcrypt.compare(pw, stored);
}

const now = () => new Date().toISOString();
const uuid = () => Crypto.randomUUID();

/* ---------- Adubamento ---------- */
const NEAR_WINDOW_DAYS = 15;
const DAY = 24 * 60 * 60 * 1000;

function addMonths(d: Date, m: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + m);
  return r;
}

function computeStatus(last: string | null | undefined, periodMonths: number, at = new Date()) {
  if (!last) return { status: 'NAO_ADUBADA' as FertilizationStatus, nextDueAt: null as Date | null };
  const nextDueAt = addMonths(new Date(last), periodMonths);
  const left = nextDueAt.getTime() - at.getTime();
  if (left <= 0) return { status: 'NAO_ADUBADA' as FertilizationStatus, nextDueAt };
  if (left <= NEAR_WINDOW_DAYS * DAY) return { status: 'PROXIMA' as FertilizationStatus, nextDueAt };
  return { status: 'ADUBADA' as FertilizationStatus, nextDueAt };
}

/* ---------- Linhas do banco → objetos da API ---------- */
type RegionRow = { id: string; number: number; name: string; ufs: string; created_at: string };
type NucleoRow = {
  id: string;
  name: string;
  region_id: string;
  fertilization_period_months: number;
  /** JSON do contorno, ou null. */
  area: string | null;
  created_at: string;
};
type PlantioRow = { id: string; nucleo_id: string; name: string; area: string; created_at: string };
type UserRow = {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: Role;
  avatar_url: string | null;
  theme: 'CLARO' | 'ESCURO';
  nucleo_id: string;
  created_at: string;
  updated_at: string;
};
type PlantRow = {
  id: string;
  species: string;
  planter_name: string;
  monitor_id: string | null;
  planted_at: string;
  photo_url: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'ATIVA' | 'FINALIZADA';
  finished_at: string | null;
  finish_reason: string | null;
  finish_description: string | null;
  nucleo_id: string;
  plantio_id: string | null;
  created_by_id: string;
  created_at: string;
  updated_at: string;
};
type FertRow = { id: string; plant_id: string; type: string; date: string; registered_by_id: string; created_at: string };

const regionLabel = (n: number) => `${n}ª Região`;

function publicRegion(r: RegionRow): Region {
  return { id: r.id, number: r.number, name: r.name, ufs: JSON.parse(r.ufs) as string[], label: regionLabel(r.number) };
}

async function regionById(id: string) {
  const db = await getDb();
  return db.getFirstAsync<RegionRow>('SELECT * FROM regions WHERE id = ?', id);
}
async function nucleoById(id: string) {
  const db = await getDb();
  return db.getFirstAsync<NucleoRow>('SELECT * FROM nucleos WHERE id = ?', id);
}

async function regionOfNucleo(nucleoId: string) {
  const n = await nucleoById(nucleoId);
  if (!n) throw new ApiError(401, 'Núcleo do usuário não encontrado');
  return n.region_id;
}

async function publicUser(u: UserRow): Promise<User> {
  const n = await nucleoById(u.nucleo_id);
  const r = n ? await regionById(n.region_id) : null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    avatarUrl: u.avatar_url,
    theme: u.theme,
    nucleoId: u.nucleo_id,
    nucleo: { id: u.nucleo_id, name: n?.name ?? '', region: r ? publicRegion(r) : undefined },
  };
}

async function userRow(id: string) {
  const db = await getDb();
  return db.getFirstAsync<UserRow>('SELECT * FROM users WHERE id = ?', id);
}

/** Plantas com núcleo, monitor e adubamentos (mais recente primeiro), já com o status de adubamento. */
async function loadPlants(where: string, ...params: (string | number)[]): Promise<Plant[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<PlantRow>(`SELECT * FROM plants WHERE ${where} ORDER BY planted_at DESC`, ...params);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => '?').join(',');
  const ferts = await db.getAllAsync<FertRow>(`SELECT * FROM fertilizations WHERE plant_id IN (${marks}) ORDER BY date DESC`, ...ids);
  const nucleos = new Map((await db.getAllAsync<NucleoRow>('SELECT * FROM nucleos')).map((n) => [n.id, n]));
  const plantioNames = new Map(
    (await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM plantios')).map((p) => [p.id, p.name]),
  );
  const monitorIds = [...new Set(rows.map((r) => r.monitor_id).filter((x): x is string => !!x))];
  const monitors = new Map(
    monitorIds.length
      ? (
          await db.getAllAsync<{ id: string; name: string }>(
            `SELECT id, name FROM users WHERE id IN (${monitorIds.map(() => '?').join(',')})`,
            ...monitorIds,
          )
        ).map((u) => [u.id, u])
      : [],
  );
  const byPlant = new Map<string, FertRow[]>();
  for (const f of ferts) {
    const list = byPlant.get(f.plant_id);
    if (list) list.push(f);
    else byPlant.set(f.plant_id, [f]);
  }
  return rows.map((p) => {
    const nucleo = nucleos.get(p.nucleo_id);
    const period = nucleo?.fertilization_period_months ?? 3;
    const own = byPlant.get(p.id) ?? [];
    const last = own[0]?.date ?? null;
    const { status, nextDueAt } = computeStatus(last, period);
    return {
      id: p.id,
      species: p.species,
      planterName: p.planter_name,
      monitorId: p.monitor_id,
      monitor: p.monitor_id ? (monitors.get(p.monitor_id) ?? null) : null,
      plantedAt: p.planted_at,
      photoUrl: p.photo_url,
      address: p.address,
      latitude: p.latitude,
      longitude: p.longitude,
      status: p.status,
      finishReason: p.finish_reason,
      nucleo: { id: p.nucleo_id, name: nucleo?.name ?? '' },
      plantio: p.plantio_id && plantioNames.has(p.plantio_id) ? { id: p.plantio_id, name: plantioNames.get(p.plantio_id)! } : null,
      fertilizations: own.map((f) => ({ id: f.id, type: f.type, date: f.date })),
      fertilizationPeriodMonths: period,
      lastFertilizationAt: last,
      nextFertilizationAt: nextDueAt ? nextDueAt.toISOString() : null,
      fertilizationStatus: status,
    };
  });
}

async function plantOr404(id: string, nucleoId: string) {
  const [p] = await loadPlants('id = ? AND nucleo_id = ?', id, nucleoId);
  if (!p) throw notFound('Planta');
  return p;
}

/* ---------- Escopo (Coordenadores escolhem o que ver, como no painel web) ---------- */

/** O que o app mostra: todas as regiões, uma região ou um núcleo. Sem escolha, o núcleo do próprio usuário. */
export type ScopeSel = { kind: 'all' } | { kind: 'region'; id: string } | { kind: 'nucleo'; id: string };

interface Scope {
  kind: ScopeSel['kind'];
  /** Núcleos do escopo. */
  ids: string[];
  /** Nome do que está sendo mostrado ("Jardim do Norte", "2ª Região · Amazonas", "Todas as regiões"). */
  name: string;
  /** O núcleo, quando o escopo é um núcleo só. */
  nucleo: NucleoRow | null;
}

/**
 * Escopo valendo para o usuário, com as mesmas regras do servidor: o Coordenador Geral vê tudo; o Regional, a
 * própria região (pedir "todas" vira a região dele); o Monitor, só o próprio núcleo. Uma escolha que não vale mais
 * (núcleo apagado, outra região) volta para o próprio núcleo.
 */
async function resolveScope(u: Me, sel?: ScopeSel | null): Promise<Scope> {
  const db = await getDb();
  const ownRegion = isGeneral(u) ? null : await regionOfNucleo(u.nucleoId);
  let want: ScopeSel = sel && isCoordinator(u) ? sel : { kind: 'nucleo', id: u.nucleoId };
  if (ownRegion && want.kind === 'all') want = { kind: 'region', id: ownRegion };

  if (want.kind === 'nucleo') {
    const n = await nucleoById(want.id);
    if (!n || (ownRegion && u.role !== 'MONITOR' && n.region_id !== ownRegion)) {
      if (sel) return resolveScope(u, null);
      throw notFound('Núcleo');
    }
    return { kind: 'nucleo', ids: [n.id], name: n.name, nucleo: n };
  }
  if (want.kind === 'region') {
    const r = await regionById(want.id);
    if (!r || (ownRegion && r.id !== ownRegion)) return resolveScope(u, null);
    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM nucleos WHERE region_id = ?', r.id);
    return { kind: 'region', ids: rows.map((x) => x.id), name: `${regionLabel(r.number)} · ${r.name}`, nucleo: null };
  }
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM nucleos');
  return { kind: 'all', ids: rows.map((x) => x.id), name: 'Todas as regiões', nucleo: null };
}

/** Condição SQL "do escopo" para a coluna de núcleo (lista vazia não casa com nada). */
function inScope(scope: Scope, column = 'nucleo_id'): [string, string[]] {
  if (!scope.ids.length) return ['0', []];
  return [`${column} IN (${scope.ids.map(() => '?').join(',')})`, scope.ids];
}

/** O usuário enxerga este núcleo? (para abrir uma planta de outro núcleo do escopo dele, só para ver) */
async function canSeeNucleo(u: Me, nucleoId: string) {
  if (isGeneral(u)) return true;
  if (u.role === 'MONITOR') return nucleoId === u.nucleoId;
  const n = await nucleoById(nucleoId);
  return !!n && n.region_id === (await regionOfNucleo(u.nucleoId));
}

/** Apaga uma foto do armazenamento interno (só as do próprio app). */
function removePhoto(url: string | null | undefined) {
  if (!url || !url.startsWith(photosDir().uri)) return;
  try {
    const f = new File(url);
    if (f.exists) f.delete();
  } catch {
    /* a foto já não existe */
  }
}

/* ---------- Autenticação ---------- */
async function login(rawEmail: string, pw: string) {
  const db = await getDb();
  const mail = email(rawEmail);
  if (!pw) throw bad('Informe a senha');
  const u = await db.getFirstAsync<UserRow>('SELECT * FROM users WHERE email = ?', mail);
  if (!u || !(await checkPassword(pw, u.password_hash))) throw new ApiError(401, 'E-mail ou senha incorretos');
  // Senha copiada do servidor (bcrypt, lenta no celular): troca pelo formato local no primeiro login
  if (!u.password_hash.startsWith('sha256$')) {
    await db.runAsync('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(pw), u.id);
  }
  return { token: u.id, user: await publicUser(u) };
}

async function register(body: { name: string; email: string; nucleoId: string; password: string; confirmPassword: string }) {
  const db = await getDb();
  const name = text(body.name, 2, 'Informe o nome');
  const mail = email(body.email);
  if (!body.nucleoId || !(await nucleoById(body.nucleoId))) throw bad('Selecione um núcleo');
  const pw = password(body.password);
  if (pw !== body.confirmPassword) throw bad('As senhas não conferem');
  const id = uuid();
  const at = now();
  await db
    .runAsync(
      `INSERT INTO users (id, name, email, password_hash, role, nucleo_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'MONITOR', ?, ?, ?)`,
      id,
      name,
      mail,
      await hashPassword(pw),
      body.nucleoId,
      at,
      at,
    )
    .catch((e) => friendlySqlError(e, 'Este e-mail já está cadastrado'));
  return { token: id, user: await publicUser((await userRow(id))!) };
}

async function me() {
  const u = await userRow((await current()).id);
  if (!u) throw notFound('Usuário');
  return publicUser(u);
}

/* ---------- Plantios (áreas de plantio do núcleo) ---------- */
type Db = Awaited<ReturnType<typeof getDb>>;
type Conn = Pick<Db, 'getAllAsync' | 'runAsync'>;

const parseRing = (json: string | null): Ring | null => (json ? (JSON.parse(json) as Ring) : null);

async function plantiosOf(nucleoId: string, conn?: Conn) {
  const c = conn ?? (await getDb());
  const rows = await c.getAllAsync<PlantioRow>('SELECT * FROM plantios WHERE nucleo_id = ?', nucleoId);
  return rows
    .map((p) => ({ id: p.id, name: p.name, area: JSON.parse(p.area) as Ring }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Plantio que contém o local (o primeiro pelo nome, se as áreas se sobrepõem), ou null. */
function plantioAt(list: { id: string; area: Ring }[], lat: unknown, lon: unknown) {
  if (lat == null || lon == null) return null;
  return list.find((p) => insideRing(Number(lon), Number(lat), p.area))?.id ?? null;
}

/** Recalcula o plantio de todas as plantas do núcleo (depois de criar, mudar ou remover plantios). */
async function reassignPlants(nucleoId: string, conn: Conn) {
  const list = await plantiosOf(nucleoId, conn);
  const rows = await conn.getAllAsync<{ id: string; latitude: number | null; longitude: number | null; plantio_id: string | null }>(
    'SELECT id, latitude, longitude, plantio_id FROM plants WHERE nucleo_id = ?',
    nucleoId,
  );
  for (const p of rows) {
    const next = plantioAt(list, p.latitude, p.longitude);
    if (next !== p.plantio_id) await conn.runAsync('UPDATE plants SET plantio_id = ? WHERE id = ?', next, p.id);
  }
}

type PlantioInput = { id?: string; name: string; area: Ring };

function plantioList(v: unknown): PlantioInput[] {
  if (!Array.isArray(v)) throw bad('Lista de plantios inválida');
  if (v.length > 50) throw bad('Plantios demais (máximo 50)');
  const list = v.map((p: { id?: unknown; name?: unknown; area?: unknown }) => ({
    ...(typeof p?.id === 'string' && p.id ? { id: p.id } : {}),
    name: text(p?.name, 2, 'Informe o nome do plantio'),
    area: ring(p?.area, 'do plantio'),
  }));
  const names = list.map((p) => p.name.toLocaleLowerCase('pt-BR'));
  const i = names.findIndex((n, j) => names.indexOf(n) !== j);
  if (i >= 0) throw bad(`Há dois plantios com o nome ${list[i].name}`);
  return list;
}

/** Deixa os plantios do núcleo iguais à lista: atualiza os com id, cria os novos e remove os que ficaram de fora. */
async function syncPlantios(nucleoId: string, list: PlantioInput[], conn: Conn) {
  const own = new Set((await plantiosOf(nucleoId, conn)).map((p) => p.id));
  if (list.some((p) => p.id && !own.has(p.id))) throw bad('Plantio inválido');
  const keep = new Set(list.filter((p) => p.id).map((p) => p.id!));
  for (const id of own) if (!keep.has(id)) await conn.runAsync('DELETE FROM plantios WHERE id = ?', id);
  for (const p of list) {
    if (p.id) await conn.runAsync('UPDATE plantios SET name = ?, area = ? WHERE id = ?', p.name, JSON.stringify(p.area), p.id);
    else
      await conn.runAsync(
        'INSERT INTO plantios (id, nucleo_id, name, area, created_at) VALUES (?, ?, ?, ?, ?)',
        uuid(),
        nucleoId,
        p.name,
        JSON.stringify(p.area),
        now(),
      );
  }
  await reassignPlants(nucleoId, conn);
}

/** Áreas dos núcleos do escopo (a de cada núcleo e as dos plantios), para os mapas do app. */
async function areas(sel?: ScopeSel | null): Promise<MapArea[]> {
  const db = await getDb();
  const scope = await resolveScope(await current(), sel);
  const [where, params] = inScope(scope, 'id');
  const nucleoRows = await db.getAllAsync<NucleoRow>(`SELECT * FROM nucleos WHERE ${where}`, ...params);
  const out: MapArea[] = [];
  for (const n of nucleoRows) {
    const own = parseRing(n.area);
    if (own) out.push({ id: n.id, kind: 'nucleo', nucleoId: n.id, name: n.name, area: own });
    for (const p of await plantiosOf(n.id)) out.push({ id: p.id, kind: 'plantio', nucleoId: n.id, name: p.name, area: p.area });
  }
  return out;
}

/* ---------- Regiões e núcleos ---------- */
async function nucleos(): Promise<Nucleo[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<NucleoRow & { r_number: number; r_name: string; r_ufs: string; r_created: string }>(
    `SELECT n.*, r.number AS r_number, r.name AS r_name, r.ufs AS r_ufs, r.created_at AS r_created
       FROM nucleos n JOIN regions r ON r.id = n.region_id`,
  );
  rows.sort((a, b) => a.r_number - b.r_number || a.name.localeCompare(b.name, 'pt-BR'));
  return rows.map((n) => ({
    id: n.id,
    name: n.name,
    region: publicRegion({ id: n.region_id, number: n.r_number, name: n.r_name, ufs: n.r_ufs, created_at: n.r_created }),
  }));
}

async function regions(): Promise<RegionWithNucleos[]> {
  const db = await getDb();
  const u = await current();
  const own = isGeneral(u) ? null : await regionOfNucleo(u.nucleoId);
  const regionRows = own
    ? await db.getAllAsync<RegionRow>('SELECT * FROM regions WHERE id = ?', own)
    : await db.getAllAsync<RegionRow>('SELECT * FROM regions ORDER BY number');
  const nucleoRows = await db.getAllAsync<NucleoRow>('SELECT * FROM nucleos');
  const users = new Map(
    (await db.getAllAsync<{ nucleo_id: string; n: number }>('SELECT nucleo_id, COUNT(*) AS n FROM users GROUP BY nucleo_id')).map((r) => [
      r.nucleo_id,
      r.n,
    ]),
  );
  const plants = new Map(
    (
      await db.getAllAsync<{ nucleo_id: string; n: number }>(
        `SELECT nucleo_id, COUNT(*) AS n FROM plants WHERE status = 'ATIVA' GROUP BY nucleo_id`,
      )
    ).map((r) => [r.nucleo_id, r.n]),
  );
  const perPlantio = new Map(
    (
      await db.getAllAsync<{ plantio_id: string; n: number }>(
        `SELECT plantio_id, COUNT(*) AS n FROM plants WHERE status = 'ATIVA' AND plantio_id IS NOT NULL GROUP BY plantio_id`,
      )
    ).map((r) => [r.plantio_id, r.n]),
  );
  const allPlantios = await db.getAllAsync<PlantioRow>('SELECT * FROM plantios');
  return regionRows.map((r) => ({
    ...publicRegion(r),
    nucleos: nucleoRows
      .filter((n) => n.region_id === r.id)
      // O monitor vê a própria região, mas só o próprio núcleo dentro dela
      .filter((n) => u.role !== 'MONITOR' || n.id === u.nucleoId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map((n) => ({
        id: n.id,
        name: n.name,
        fertilizationPeriodMonths: n.fertilization_period_months,
        users: users.get(n.id) ?? 0,
        activePlants: plants.get(n.id) ?? 0,
        area: parseRing(n.area),
        plantios: allPlantios
          .filter((p) => p.nucleo_id === n.id)
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
          .map((p) => ({ id: p.id, name: p.name, area: JSON.parse(p.area) as Ring, activePlants: perPlantio.get(p.id) ?? 0 })),
      })),
  }));
}

function regionNumber(v: unknown) {
  const n = Number(v);
  if (!Number.isInteger(n)) throw bad('Número inválido');
  if (n < 1) throw bad('O número da região começa em 1');
  if (n > 99) throw bad('Número muito alto');
  return n;
}

async function createRegion(body: { number: number; name: string; ufs: string[] }): Promise<RegionWithNucleos> {
  const db = await getDb();
  requireRole(await current(), 'COORDENADOR_GERAL');
  const number = regionNumber(body.number);
  const name = text(body.name, 2, 'Informe o nome da região');
  const ufs = ufList(body.ufs);
  const id = uuid();
  await db
    .runAsync(
      'INSERT INTO regions (id, number, name, ufs, created_at) VALUES (?, ?, ?, ?, ?)',
      id,
      number,
      name,
      JSON.stringify(ufs),
      now(),
    )
    .catch((e) => friendlySqlError(e, `Já existe a ${regionLabel(number)}`));
  return { ...publicRegion((await regionById(id))!), nucleos: [] };
}

async function updateRegion(id: string, body: Partial<{ number: number; name: string; ufs: string[] }>): Promise<Region> {
  const db = await getDb();
  requireRole(await current(), 'COORDENADOR_GERAL');
  const r = await regionById(id);
  if (!r) throw notFound('Região');
  const number = body.number !== undefined ? regionNumber(body.number) : r.number;
  const name = body.name !== undefined ? text(body.name, 2, 'Informe o nome da região') : r.name;
  const ufs = body.ufs !== undefined ? JSON.stringify(ufList(body.ufs)) : r.ufs;
  await db
    .runAsync('UPDATE regions SET number = ?, name = ?, ufs = ? WHERE id = ?', number, name, ufs, id)
    .catch((e) => friendlySqlError(e, `Já existe a ${regionLabel(number)}`));
  return publicRegion((await regionById(id))!);
}

async function deleteRegion(id: string) {
  const db = await getDb();
  requireRole(await current(), 'COORDENADOR_GERAL');
  const { n } = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM nucleos WHERE region_id = ?', id))!;
  if (n > 0) throw new ApiError(409, 'Mova ou remova os núcleos desta região antes de removê-la');
  const res = await db.runAsync('DELETE FROM regions WHERE id = ?', id);
  if (!res.changes) throw notFound('Região');
}

/** O Coordenador Regional só cria e edita núcleos na própria região; o Geral, em qualquer uma. */
async function assertCanManageRegion(u: Me, regionId: string) {
  if (!isCoordinator(u)) throw new ApiError(403, 'Você não tem permissão para esta ação');
  if (isGeneral(u)) return;
  if ((await regionOfNucleo(u.nucleoId)) !== regionId) throw new ApiError(403, 'Você só pode gerenciar núcleos da sua região');
}

async function nucleoOut(id: string): Promise<Nucleo> {
  const n = (await nucleoById(id))!;
  const r = await regionById(n.region_id);
  return { id: n.id, name: n.name, region: r ? publicRegion(r) : undefined };
}

async function createNucleo(body: NucleoInput) {
  const db = await getDb();
  const u = await current();
  const name = text(body.name, 2, 'Informe o nome do núcleo');
  if (!body.regionId || !(await regionById(body.regionId))) throw bad('Região inválida');
  await assertCanManageRegion(u, body.regionId);
  const period = body.fertilizationPeriodMonths !== undefined ? months(body.fertilizationPeriodMonths) : 3;
  if (!body.area) throw bad('Desenhe a área do núcleo no mapa');
  const area = ring(body.area, 'do núcleo');
  const list = body.plantios ? plantioList(body.plantios) : [];
  const id = uuid();
  await db
    .withExclusiveTransactionAsync(async (tx) => {
      await tx.runAsync(
        'INSERT INTO nucleos (id, name, region_id, fertilization_period_months, area, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        id,
        name,
        body.regionId,
        period,
        JSON.stringify(area),
        now(),
      );
      if (list.length) await syncPlantios(id, list, tx);
    })
    .catch((e) => friendlySqlError(e, `Já existe um núcleo chamado ${name}`));
  return nucleoOut(id);
}

async function updateNucleo(id: string, body: Partial<NucleoInput>) {
  const db = await getDb();
  const u = await current();
  const n = await nucleoById(id);
  if (!n) throw notFound('Núcleo');
  await assertCanManageRegion(u, n.region_id);
  const name = body.name !== undefined ? text(body.name, 2, 'Informe o nome do núcleo') : n.name;
  let regionId = n.region_id;
  if (body.regionId && body.regionId !== n.region_id) {
    if (!isGeneral(u)) throw new ApiError(403, 'Só o Coordenador Geral muda o núcleo de região');
    if (!(await regionById(body.regionId))) throw bad('Região inválida');
    regionId = body.regionId;
  }
  const period = body.fertilizationPeriodMonths !== undefined ? months(body.fertilizationPeriodMonths) : n.fertilization_period_months;
  const area = body.area !== undefined ? JSON.stringify(ring(body.area, 'do núcleo')) : n.area;
  const list = body.plantios !== undefined ? plantioList(body.plantios) : null;
  await db
    .withExclusiveTransactionAsync(async (tx) => {
      await tx.runAsync(
        'UPDATE nucleos SET name = ?, region_id = ?, fertilization_period_months = ?, area = ? WHERE id = ?',
        name,
        regionId,
        period,
        area,
        id,
      );
      if (list) await syncPlantios(id, list, tx);
    })
    .catch((e) => friendlySqlError(e, `Já existe um núcleo chamado ${name}`));
  return nucleoOut(id);
}

async function deleteNucleo(id: string) {
  const db = await getDb();
  const u = await current();
  const n = await nucleoById(id);
  if (!n) throw notFound('Núcleo');
  await assertCanManageRegion(u, n.region_id);
  const users = (await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM users WHERE nucleo_id = ?', id))!.c;
  const plants = (await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM plants WHERE nucleo_id = ?', id))!.c;
  if (users > 0 || plants > 0) throw new ApiError(409, 'Este núcleo ainda tem pessoas ou plantas: mova ou remova antes');
  await db.runAsync('DELETE FROM nucleos WHERE id = ?', id);
}

/* ---------- Dashboard e estatísticas do núcleo ---------- */
const pctOf = (total: number) => (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

async function dashboard(sel?: ScopeSel | null): Promise<Dashboard> {
  const scope = await resolveScope(await current(), sel);
  const [where, params] = inScope(scope);
  const active = await loadPlants(`${where} AND status = 'ATIVA'`, ...params);
  const counts = { ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 };
  for (const p of active) counts[p.fertilizationStatus]++;
  const pct = pctOf(active.length);
  return {
    nucleo: { id: scope.nucleo?.id ?? '', name: scope.name },
    scope: scope.kind,
    totalPlants: active.length,
    speciesCount: new Set(active.map((p) => p.species.trim().toLowerCase())).size,
    fertilized: { count: counts.ADUBADA, percent: pct(counts.ADUBADA) },
    near: { count: counts.PROXIMA, percent: pct(counts.PROXIMA) },
    notFertilized: { count: counts.NAO_ADUBADA, percent: pct(counts.NAO_ADUBADA) },
  };
}

function tally<T>(items: T[], key: (t: T) => string | null | undefined) {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it)?.trim();
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
}

async function nucleoStats(sel?: ScopeSel | null): Promise<NucleoStats> {
  const db = await getDb();
  const scope = await resolveScope(await current(), sel);
  const [where, params] = inScope(scope);
  const all = await db.getAllAsync<PlantRow>(`SELECT * FROM plants WHERE ${where}`, ...params);
  // Cada núcleo tem o seu período de adubação
  const periods = new Map(
    (await db.getAllAsync<NucleoRow>(`SELECT * FROM nucleos WHERE ${inScope(scope, 'id')[0]}`, ...params)).map((n) => [
      n.id,
      n.fertilization_period_months,
    ]),
  );
  const ferts = all.length
    ? await db.getAllAsync<FertRow>(
        `SELECT * FROM fertilizations WHERE plant_id IN (${all.map(() => '?').join(',')}) ORDER BY date DESC`,
        ...all.map((p) => p.id),
      )
    : [];
  const members = await db.getAllAsync<UserRow>(`SELECT * FROM users WHERE ${where}`, ...params);
  const lastOf = new Map<string, string>();
  const countOf = new Map<string, number>();
  for (const f of ferts) {
    if (!lastOf.has(f.plant_id)) lastOf.set(f.plant_id, f.date);
    countOf.set(f.plant_id, (countOf.get(f.plant_id) ?? 0) + 1);
  }

  const at = new Date();
  const period = scope.nucleo?.fertilization_period_months ?? 0;
  const active = all.filter((p) => p.status === 'ATIVA');
  const counts = { ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 };
  const overdue: NucleoStats['overdue'] = [];
  const upcoming: NucleoStats['upcoming'] = [];
  for (const p of active) {
    const { status, nextDueAt } = computeStatus(lastOf.get(p.id), periods.get(p.nucleo_id) ?? 3, at);
    counts[status]++;
    const base = { id: p.id, species: p.species, photoUrl: p.photo_url };
    if (status === 'NAO_ADUBADA')
      overdue.push({ ...base, days: nextDueAt ? Math.floor((at.getTime() - nextDueAt.getTime()) / DAY) : null });
    else if (nextDueAt && nextDueAt.getTime() - at.getTime() <= 30 * DAY)
      upcoming.push({ ...base, days: Math.ceil((nextDueAt.getTime() - at.getTime()) / DAY) });
  }
  overdue.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity));
  upcoming.sort((a, b) => a.days - b.days);

  const pct = pctOf(active.length);
  const monthsList = Array.from({ length: 6 }, (_, i) => {
    const start = new Date(at.getFullYear(), at.getMonth() - 5 + i, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const inMonth = (iso: string) => {
      const d = new Date(iso);
      return d >= start && d < end;
    };
    return {
      start: start.toISOString(),
      planted: all.filter((p) => inMonth(p.planted_at)).length,
      fertilized: ferts.filter((f) => inMonth(f.date)).length,
    };
  });
  const species = tally(active, (p) => p.species);
  const byFert = new Map(tally(ferts, (f) => f.registered_by_id).map((t) => [t.name, t.count]));
  const ages = active.map((p) => (at.getTime() - new Date(p.planted_at).getTime()) / DAY);

  return {
    nucleo: { id: scope.nucleo?.id ?? '', name: scope.name, periodMonths: period },
    scope: scope.kind,
    nucleoCount: scope.ids.length,
    total: all.length,
    active: active.length,
    finished: all.length - active.length,
    species: species.length,
    members: members.length,
    withLocation: active.filter((p) => p.latitude != null).length,
    withPhoto: active.filter((p) => p.photo_url).length,
    fertilized: { count: counts.ADUBADA, percent: pct(counts.ADUBADA) },
    near: { count: counts.PROXIMA, percent: pct(counts.PROXIMA) },
    notFertilized: { count: counts.NAO_ADUBADA, percent: pct(counts.NAO_ADUBADA) },
    neverFertilized: active.filter((p) => !countOf.get(p.id)).length,
    fertilizations: ferts.length,
    last30: ferts.filter((f) => at.getTime() - new Date(f.date).getTime() <= 30 * DAY).length,
    avgAgeDays: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : 0,
    overdue: overdue.slice(0, 5),
    overdueTotal: overdue.length,
    upcoming: upcoming.slice(0, 5),
    upcomingTotal: upcoming.length,
    months: monthsList,
    topSpecies: species.slice(0, 5),
    topPlanters: tally(all, (p) => p.planter_name).slice(0, 5),
    topMonitors: members
      .map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatar_url, count: byFert.get(m.id) ?? 0 }))
      .filter((m) => m.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    finishReasons: tally(
      all.filter((p) => p.status === 'FINALIZADA'),
      (p) => p.finish_reason,
    ).slice(0, 4),
  };
}

/* ---------- Plantas ---------- */
async function plants(q = '', sel?: ScopeSel | null) {
  const scope = await resolveScope(await current(), sel);
  const [where, params] = inScope(scope);
  const term = q.trim();
  return term
    ? loadPlants(`${where} AND status = 'ATIVA' AND species LIKE ?`, ...params, `%${term}%`)
    : loadPlants(`${where} AND status = 'ATIVA'`, ...params);
}

/** Uma planta: a do próprio núcleo ou, para Coordenadores, de outro núcleo do escopo deles (só para ver). */
async function plant(id: string) {
  const u = await current();
  const [p] = await loadPlants('id = ?', id);
  if (!p || !(await canSeeNucleo(u, p.nucleo.id))) throw notFound('Planta');
  return p;
}

function plantFields(body: Partial<PlantInput>, partial: boolean) {
  const out: Record<string, string | number | null> = {};
  if (!partial || body.species !== undefined) out.species = text(body.species, 2, 'Informe o nome da espécie');
  if (!partial || body.planterName !== undefined) out.planter_name = text(body.planterName, 2, 'Informe o nome do plantador');
  if (body.monitorId !== undefined) out.monitor_id = body.monitorId || null;
  if (!partial || body.plantedAt !== undefined) out.planted_at = date(body.plantedAt, 'Informe a data do plantio');
  if (body.photoUrl !== undefined) out.photo_url = body.photoUrl || null;
  if (body.address !== undefined) out.address = body.address || null;
  if (body.latitude !== undefined) out.latitude = coord(body.latitude, 90);
  if (body.longitude !== undefined) out.longitude = coord(body.longitude, 180);
  return out;
}

async function createPlant(body: PlantInput) {
  const db = await getDb();
  const u = await current();
  const fields = plantFields(body, false);
  if (fields.monitor_id && !(await userRow(String(fields.monitor_id)))) throw bad('Monitor inválido');
  const id = uuid();
  const at = now();
  const plantio_id = plantioAt(await plantiosOf(u.nucleoId), fields.latitude, fields.longitude);
  const cols = { id, ...fields, nucleo_id: u.nucleoId, plantio_id, created_by_id: u.id, created_at: at, updated_at: at };
  const keys = Object.keys(cols);
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.runAsync(`INSERT INTO plants (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(cols));
    if (body.initialFertilization) {
      const type = (body.initialFertilization.type ?? '').trim() || 'Não informado';
      const when = body.initialFertilization.date ? date(body.initialFertilization.date) : at;
      await tx.runAsync(
        'INSERT INTO fertilizations (id, plant_id, type, date, registered_by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        uuid(),
        id,
        type,
        when,
        u.id,
        at,
      );
    }
  });
  return plantOr404(id, u.nucleoId);
}

async function updatePlant(id: string, body: Partial<PlantInput>) {
  const db = await getDb();
  const u = await current();
  const before = await plantOr404(id, u.nucleoId);
  const fields = plantFields(body, true);
  // Local mudou: a planta pode ter mudado de plantio
  if ('latitude' in fields || 'longitude' in fields) {
    const lat = 'latitude' in fields ? fields.latitude : before.latitude;
    const lon = 'longitude' in fields ? fields.longitude : before.longitude;
    fields.plantio_id = plantioAt(await plantiosOf(u.nucleoId), lat, lon);
  }
  const keys = Object.keys(fields);
  if (keys.length) {
    await db.runAsync(
      `UPDATE plants SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
      ...Object.values(fields),
      now(),
      id,
    );
    // Foto trocada: apaga a antiga do armazenamento
    if ('photo_url' in fields && fields.photo_url !== before.photoUrl) removePhoto(before.photoUrl);
  }
  return plantOr404(id, u.nucleoId);
}

async function finishPlant(id: string, reason: string, description?: string) {
  const db = await getDb();
  const u = await current();
  await plantOr404(id, u.nucleoId);
  const why = text(reason, 2, 'Informe o motivo');
  const at = now();
  await db.runAsync(
    `UPDATE plants SET status = 'FINALIZADA', finished_at = ?, finish_reason = ?, finish_description = ?, updated_at = ? WHERE id = ?`,
    at,
    why,
    description ?? null,
    at,
    id,
  );
  return plantOr404(id, u.nucleoId);
}

async function fertilize(id: string, type: string, when?: string) {
  const db = await getDb();
  const u = await current();
  const p = await plantOr404(id, u.nucleoId);
  if (p.status === 'FINALIZADA') throw bad('Esta planta já foi finalizada');
  const kind = text(type, 1, 'Informe o tipo do adubo');
  const at = now();
  await db.runAsync(
    'INSERT INTO fertilizations (id, plant_id, type, date, registered_by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    uuid(),
    id,
    kind,
    when ? date(when) : at,
    u.id,
    at,
  );
  return plantOr404(id, u.nucleoId);
}

async function deletePlant(id: string) {
  const db = await getDb();
  const u = await current();
  const p = await plantOr404(id, u.nucleoId);
  await db.runAsync('DELETE FROM plants WHERE id = ?', id);
  removePhoto(p.photoUrl);
}

/* ---------- Usuários ---------- */
/** O Regional só gerencia pessoas de núcleos da própria região e não define Coordenador Geral. */
async function assertCanManage(u: Me, target: { nucleoId?: string; role?: string }) {
  if (isGeneral(u)) return;
  if (target.role === 'COORDENADOR_GERAL') throw new ApiError(403, 'Só o Coordenador Geral define esse cargo');
  if (target.nucleoId && (await regionOfNucleo(target.nucleoId).catch(() => null)) !== (await regionOfNucleo(u.nucleoId))) {
    throw new ApiError(403, 'Você só pode gerenciar pessoas da sua região');
  }
}

async function users(q = '') {
  const db = await getDb();
  const u = await current();
  let list = await db.getAllAsync<UserRow>('SELECT * FROM users ORDER BY name COLLATE NOCASE');
  if (!isGeneral(u)) {
    const region = await regionOfNucleo(u.nucleoId);
    const ids = new Set((await db.getAllAsync<{ id: string }>('SELECT id FROM nucleos WHERE region_id = ?', region)).map((r) => r.id));
    list = list.filter((x) => ids.has(x.nucleo_id));
  }
  const term = q.trim().toLowerCase();
  if (term) {
    const nucleoMatch = new Set(
      (await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM nucleos'))
        .filter((n) => n.name.toLowerCase().includes(term))
        .map((n) => n.id),
    );
    const coord = /coord|geral|regional/i.test(term);
    const monit = /monit/i.test(term);
    list = list.filter(
      (x) =>
        x.name.toLowerCase().includes(term) ||
        nucleoMatch.has(x.nucleo_id) ||
        (coord && x.role !== 'MONITOR') ||
        (monit && x.role === 'MONITOR'),
    );
  }
  return Promise.all(list.map(publicUser));
}

async function user(id: string) {
  await current();
  const u = await userRow(id);
  if (!u) throw notFound('Usuário');
  return publicUser(u);
}

const WEEKS = 8;
/** Início (segunda-feira, 0h UTC) da semana de `d`. */
function weekStart(d: Date) {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
}

async function userStats(id: string): Promise<UserStats> {
  const db = await getDb();
  await current();
  const u = await userRow(id);
  if (!u) throw notFound('Usuário');
  const mine = await loadPlants('created_by_id = ? OR monitor_id = ?', id, id);
  const done = await db.getAllAsync<{ plant_id: string; date: string }>(
    'SELECT plant_id, date FROM fertilizations WHERE registered_by_id = ?',
    id,
  );
  const { c: nucleoPlants } = (await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) AS c FROM plants WHERE nucleo_id = ? AND status = 'ATIVA'`,
    u.nucleo_id,
  ))!;

  const active = mine.filter((p) => p.status === 'ATIVA');
  const upToDate = active.filter((p) => p.fertilizationStatus === 'ADUBADA').length;

  const bySpecies = new Map<string, { name: string; n: number }>();
  for (const p of mine) {
    const key = p.species.trim().toLowerCase();
    const cur = bySpecies.get(key) ?? { name: p.species.trim(), n: 0 };
    cur.n++;
    bySpecies.set(key, cur);
  }
  const top = [...bySpecies.values()].sort((a, b) => b.n - a.n)[0] ?? null;

  const first = new Date(weekStart(new Date()).getTime() - (WEEKS - 1) * 7 * DAY);
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({
    start: new Date(first.getTime() + i * 7 * DAY).toISOString(),
    planted: 0,
    fertilized: 0,
  }));
  const weekdays = Array<number>(7).fill(0);
  const track = (iso: string, kind: 'planted' | 'fertilized') => {
    const d = new Date(iso);
    weekdays[d.getUTCDay()]++;
    const i = Math.floor((d.getTime() - first.getTime()) / (7 * DAY));
    if (i >= 0 && i < WEEKS) weeks[i][kind]++;
  };
  mine.forEach((p) => track(p.plantedAt, 'planted'));
  done.forEach((f) => track(f.date, 'fertilized'));
  const busiest = Math.max(...weekdays);
  const recent = weeks.reduce((sum, w) => sum + w.planted + w.fertilized, 0);

  return {
    joinedAt: u.created_at,
    planted: mine.length,
    active: active.length,
    upToDate,
    fertilizedPlants: new Set(done.map((f) => f.plant_id)).size,
    fertilizations: done.length,
    species: bySpecies.size,
    nucleoPlants,
    topSpecies: top?.name ?? null,
    bestWeekday: busiest > 0 ? weekdays.indexOf(busiest) : null,
    perWeek: Math.round((recent / WEEKS) * 10) / 10,
    weeks,
  };
}

type UserBody = { name: string; email: string; role: Role; nucleoId: string; password: string; avatarUrl?: string | null };

async function createUser(body: UserBody) {
  const db = await getDb();
  const u = await current();
  requireRole(u, 'COORDENADOR_GERAL', 'COORDENADOR_REGIONAL');
  const name = text(body.name, 2, 'Informe o nome');
  const mail = email(body.email);
  const r = role(body.role);
  if (!body.nucleoId || !(await nucleoById(body.nucleoId))) throw bad('Selecione um núcleo');
  const pw = password(body.password);
  await assertCanManage(u, { nucleoId: body.nucleoId, role: r });
  const id = uuid();
  const at = now();
  await db
    .runAsync(
      `INSERT INTO users (id, name, email, password_hash, role, avatar_url, nucleo_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      name,
      mail,
      await hashPassword(pw),
      r,
      body.avatarUrl ?? null,
      body.nucleoId,
      at,
      at,
    )
    .catch((e) => friendlySqlError(e, 'Este e-mail já está cadastrado'));
  return publicUser((await userRow(id))!);
}

/** O próprio usuário edita seus dados; só o coordenador muda cargo e núcleo ou edita outras pessoas. */
async function updateUser(id: string, body: Partial<UserBody>) {
  const db = await getDb();
  const u = await current();
  const isSelf = u.id === id;
  if (!isSelf && !isCoordinator(u)) throw new ApiError(403, 'Você não tem permissão para esta ação');
  const target = await userRow(id);
  if (!target) throw notFound('Usuário');

  const fields: Record<string, string | null> = {};
  if (body.name !== undefined) fields.name = text(body.name, 2, 'Informe o nome');
  if (body.email !== undefined) fields.email = email(body.email);
  if (body.avatarUrl !== undefined) fields.avatar_url = body.avatarUrl || null;
  if (isCoordinator(u)) {
    if (body.role !== undefined) fields.role = role(body.role);
    if (body.nucleoId !== undefined) {
      if (!(await nucleoById(body.nucleoId))) throw bad('Selecione um núcleo');
      fields.nucleo_id = body.nucleoId;
    }
    if (!isSelf) await assertCanManage(u, { nucleoId: target.nucleo_id, role: target.role });
    await assertCanManage(u, { nucleoId: body.nucleoId, role: body.role === target.role ? undefined : body.role });
  }
  if (body.password) fields.password_hash = await hashPassword(password(body.password));

  const keys = Object.keys(fields);
  if (keys.length) {
    await db
      .runAsync(
        `UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        ...Object.values(fields),
        now(),
        id,
      )
      .catch((e) => friendlySqlError(e, 'Este e-mail já está cadastrado'));
    if ('avatar_url' in fields && fields.avatar_url !== target.avatar_url) removePhoto(target.avatar_url);
  }
  return publicUser((await userRow(id))!);
}

async function deleteUser(id: string) {
  const db = await getDb();
  const u = await current();
  requireRole(u, 'COORDENADOR_GERAL', 'COORDENADOR_REGIONAL');
  if (u.id === id) throw bad('Você não pode remover a si mesmo');
  const target = await userRow(id);
  if (!target) throw notFound('Usuário');
  await assertCanManage(u, { nucleoId: target.nucleo_id, role: target.role });
  await db.runAsync('DELETE FROM users WHERE id = ?', id).catch((e) => friendlySqlError(e));
  removePhoto(target.avatar_url);
}

/* ---------- Preferências, bugs e fotos ---------- */
async function preferences() {
  const u = await current();
  const row = (await userRow(u.id))!;
  const n = await nucleoById(u.nucleoId);
  return { theme: row.theme, fertilizationPeriodMonths: n?.fertilization_period_months ?? 3 };
}

async function setTheme(theme: 'CLARO' | 'ESCURO') {
  const db = await getDb();
  const u = await current();
  if (theme !== 'CLARO' && theme !== 'ESCURO') throw bad('Tema inválido');
  await db.runAsync('UPDATE users SET theme = ? WHERE id = ?', theme, u.id);
  return { theme };
}

async function setFertilizationPeriod(m: number) {
  const db = await getDb();
  const u = await current();
  const value = months(m);
  await db.runAsync('UPDATE nucleos SET fertilization_period_months = ? WHERE id = ?', value, u.nucleoId);
  return { fertilizationPeriodMonths: value };
}

async function reportBug(description: string) {
  const db = await getDb();
  const u = await current();
  const desc = text(description, 10, 'Descreva o bug com mais detalhes');
  const id = uuid();
  await db.runAsync('INSERT INTO bug_reports (id, description, user_id, created_at) VALUES (?, ?, ?, ?)', id, desc, u.id, now());
  return { id, description: desc };
}

/** Copia a imagem escolhida (câmera ou galeria, que ficam no cache) para a pasta de fotos do app. */
async function upload(uri: string) {
  const ext = (uri.split('?')[0].split('.').pop() ?? 'jpg').toLowerCase();
  const dest = new File(photosDir(), `${uuid()}.${/^(png|jpe?g|webp|heic)$/.test(ext) ? ext : 'jpg'}`);
  try {
    await new File(uri).copy(dest);
  } catch {
    throw new ApiError(400, 'Não foi possível salvar a foto. Tente novamente.');
  }
  return { url: dest.uri };
}

export const localApi = {
  login,
  register,
  me,
  nucleos,
  regions,
  createRegion,
  updateRegion,
  deleteRegion,
  createNucleo,
  updateNucleo,
  deleteNucleo,
  areas,
  dashboard,
  nucleoStats,
  plants,
  plant,
  createPlant,
  updatePlant,
  finishPlant,
  fertilize,
  deletePlant,
  users,
  user,
  userStats,
  createUser,
  updateUser,
  deleteUser,
  preferences,
  setTheme,
  setFertilizationPeriod,
  reportBug,
  upload,
};
