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
import { BRAZIL, compareRegions, normalizeCountry, regionLabel } from '../regions';
import { isContinent } from '../places';
import { OfflineError, request, setRemoteToken } from '../remote';
import { session } from '../session';
import { getDb, getMeta, photosDir, resetLocalData, setMeta } from './db';
import { ApiError, friendlySqlError, notFound } from './errors';
import { enqueue, exclusive, notifyLocalChange } from './outbox';
import { toLocalPhoto, toServerPhoto } from './photos';

/**
 * O app funciona sem internet: lê e grava no SQLite do celular, com as mesmas regras do servidor (permissões do
 * Coordenador Geral, Regional e Monitor, validações, adubamento e estatísticas). Cada alteração também entra na
 * fila de envio (outbox.ts), com o mesmo pedido que a API entende; sync.ts envia quando há internet.
 *
 * Entrar, criar conta e gerenciar pessoas (senha, e-mail único) acontecem direto no servidor e exigem internet.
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

/** Usuário logado. Só o Coordenador Geral pode estar sem núcleo. */
type Me = { id: string; role: Role; nucleoId: string | null };

/** Usuário logado, lido do banco a cada chamada (mudanças de cargo valem na hora). */
async function current(): Promise<Me> {
  const db = await getDb();
  const row = sessionUserId
    ? await db.getFirstAsync<{ id: string; role: Role; nucleo_id: string | null }>(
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

/** Núcleo do próprio usuário, para o que só existe dentro de um núcleo (o Geral sem núcleo escolhe um no perfil). */
function ownNucleo(u: Me): string {
  if (!u.nucleoId) throw new ApiError(400, 'Escolha o seu núcleo no perfil para fazer isso');
  return u.nucleoId;
}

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
/** No Brasil a região precisa de estados; fora dele, não tem (os estados são brasileiros). */
function regionUfs(country: string, v: unknown) {
  return country === BRAZIL ? ufList(v) : [];
}
/** Fora do Brasil: países (sigla ISO) e continentes inteiros; no Brasil, nenhum (a região vai pelos estados). */
function regionPlaces(country: string, v: unknown) {
  if (country === BRAZIL || v == null) return [];
  if (!Array.isArray(v)) throw bad('País ou continente inválido');
  const list = v.map((p) => {
    const t = String(p).trim();
    return t.length === 2 ? t.toUpperCase() : t.toLowerCase();
  });
  if (list.some((p) => !/^[A-Z]{2}$/.test(p) && !isContinent(p))) throw bad('País ou continente inválido');
  if (list.length > 80) throw bad('Lugares demais (máximo 80)');
  return [...new Set(list)];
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

/* ---------- Senha do login sem internet ---------- */
/** SHA-256 com sal aleatório ("sha256$sal$hash"), guardado só para o último usuário que entrou neste celular. */
async function hashPassword(pw: string) {
  const salt = Array.from(Crypto.getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + pw);
  return `sha256$${salt}$${digest}`;
}

async function checkPassword(pw: string, stored: string) {
  const [kind, salt, digest] = stored.split('$');
  if (kind !== 'sha256') return false;
  return (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + pw)) === digest;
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
type RegionRow = { id: string; country: string; number: number; name: string; ufs: string; places: string; created_at: string };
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
  role: Role;
  avatar_url: string | null;
  theme: 'CLARO' | 'ESCURO';
  /** Nulo só para o Coordenador Geral sem núcleo. */
  nucleo_id: string | null;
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

function publicRegion(r: RegionRow): Region {
  return {
    id: r.id,
    country: r.country,
    number: r.number,
    name: r.name,
    ufs: JSON.parse(r.ufs) as string[],
    places: JSON.parse(r.places || '[]') as string[],
    label: regionLabel(r.number, r.country),
  };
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
  const n = u.nucleo_id ? await nucleoById(u.nucleo_id) : null;
  const r = n ? await regionById(n.region_id) : null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    avatarUrl: u.avatar_url,
    theme: u.theme,
    nucleoId: u.nucleo_id,
    nucleo: u.nucleo_id ? { id: u.nucleo_id, name: n?.name ?? '', region: r ? publicRegion(r) : undefined } : null,
  };
}

async function userRow(id: string) {
  const db = await getDb();
  return db.getFirstAsync<UserRow>('SELECT * FROM users WHERE id = ?', id);
}

/** Usuário como a API devolve (login, cadastro e as rotas de /users). */
type ServerUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string | null;
  theme: 'CLARO' | 'ESCURO';
  nucleoId: string | null;
  createdAt?: string;
  updatedAt?: string;
};

/** Grava no celular a pessoa que veio do servidor (a foto enviada daqui continua sendo o arquivo local). */
async function saveServerUser(u: ServerUser) {
  const db = await getDb();
  const at = now();
  await db.runAsync(
    `INSERT INTO users (id, name, email, role, avatar_url, theme, nucleo_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email, role = excluded.role,
       avatar_url = excluded.avatar_url, theme = excluded.theme, nucleo_id = excluded.nucleo_id, updated_at = excluded.updated_at`,
    u.id,
    u.name,
    u.email,
    u.role,
    await toLocalPhoto(u.avatarUrl, db),
    u.theme,
    u.nucleoId,
    u.createdAt ?? at,
    u.updatedAt ?? at,
  );
  return (await userRow(u.id))!;
}

/** Erro de "sem internet" para o que só acontece no servidor. */
async function online<T>(what: string, fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof OfflineError) throw new ApiError(503, `Sem conexão com o servidor: conecte-se à internet para ${what}`);
    throw e;
  }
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
  const ownRegion = isGeneral(u) ? null : await regionOfNucleo(ownNucleo(u));
  // Sem escolha: o próprio núcleo (o Geral sem núcleo vê todas as regiões)
  const fallback: ScopeSel = u.nucleoId ? { kind: 'nucleo', id: u.nucleoId } : { kind: 'all' };
  let want: ScopeSel = sel && isCoordinator(u) ? sel : fallback;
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
    return { kind: 'region', ids: rows.map((x) => x.id), name: `${regionLabel(r.number, r.country)} · ${r.name}`, nucleo: null };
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
  return !!n && n.region_id === (await regionOfNucleo(ownNucleo(u)));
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

/* ---------- Autenticação (no servidor; sem internet, só o último usuário deste celular) ---------- */

/**
 * Senha de quem entrou sem internet, guardada só na memória: quando a conexão volta, o app entra no servidor
 * sozinho para enviar a fila (ver `renewSession`). Some ao fechar o app.
 */
let offlinePassword: { email: string; password: string } | null = null;

const LOGIN_TIMEOUT_MS = 8000;

/** Começa a sessão com a resposta do servidor. Outra conta neste celular: apaga a cópia local da anterior. */
async function startServerSession(res: { token: string; user: ServerUser }, mail: string, pw: string) {
  const owner = await getMeta('owner');
  if (owner && owner !== res.user.id) await resetLocalData();
  await exclusive(() => saveServerUser(res.user));
  await setMeta('owner', res.user.id);
  setRemoteToken(res.token);
  await session.save(res.user.id, res.token);
  await session.saveOffline({ userId: res.user.id, email: mail, hash: await hashPassword(pw) });
  offlinePassword = null;
  return { token: res.user.id, user: await publicUser((await userRow(res.user.id))!) };
}

async function login(rawEmail: string, pw: string) {
  const mail = email(rawEmail);
  if (!pw) throw bad('Informe a senha');
  try {
    // Espera pouco: sem resposta, entra com a cópia do celular (servidor fora do ar não pode segurar a tela de login)
    const res = await request<{ token: string; user: ServerUser }>('POST', '/auth/login', {
      body: { email: mail, password: pw },
      timeoutMs: LOGIN_TIMEOUT_MS,
    });
    return await startServerSession(res, mail, pw);
  } catch (e) {
    if (!(e instanceof OfflineError)) throw e;
    // Sem internet: confere a senha guardada do último usuário que entrou neste celular
    const saved = await session.offline();
    const row = saved && saved.email === mail && (await checkPassword(pw, saved.hash)) ? await userRow(saved.userId) : null;
    if (!row) {
      throw new ApiError(
        503,
        'Sem conexão com o servidor. Sem internet, só entra a conta que entrou por último neste celular, com a mesma senha.',
      );
    }
    offlinePassword = { email: mail, password: pw };
    await session.save(row.id, (await session.jwt()) ?? '');
    return { token: row.id, user: await publicUser(row) };
  }
}

/**
 * Sessão no servidor vencida ou ausente (entrou sem internet): entra de novo com a senha da memória, se houver.
 * Devolve o token novo, ou null se a pessoa precisa entrar de novo.
 */
export async function renewSession() {
  if (!offlinePassword) return null;
  const res = await request<{ token: string; user: ServerUser }>('POST', '/auth/login', {
    body: { email: offlinePassword.email, password: offlinePassword.password },
  });
  if (res.user.id !== sessionUserId) return null;
  await exclusive(() => saveServerUser(res.user));
  setRemoteToken(res.token);
  await session.save(res.user.id, res.token);
  offlinePassword = null;
  return res.token;
}

/** "Criar conta": no servidor (exige internet). A conta entra como Monitor; o coordenador promove depois. */
async function register(body: { name: string; email: string; nucleoId: string; password: string; confirmPassword: string }) {
  const name = text(body.name, 2, 'Informe o nome');
  const mail = email(body.email);
  if (!body.nucleoId) throw bad('Selecione um núcleo');
  const pw = password(body.password);
  if (pw !== body.confirmPassword) throw bad('As senhas não conferem');
  const res = await online('criar a conta', () =>
    request<{ token: string; user: ServerUser }>('POST', '/auth/register', {
      body: { name, email: mail, nucleoId: body.nucleoId, password: pw, confirmPassword: pw },
    }),
  );
  return startServerSession(res, mail, pw);
}

/** Sair: a cópia local fica (a mesma conta entra de novo e continua de onde parou). */
async function logout() {
  setRemoteToken(null);
  offlinePassword = null;
  await session.clear();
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

/** Plantio com id: o novo já ganha o id aqui, e o servidor cria com o mesmo id quando a alteração chegar. */
type PlantioInput = { id: string; name: string; area: Ring };

function plantioList(v: unknown): PlantioInput[] {
  if (!Array.isArray(v)) throw bad('Lista de plantios inválida');
  if (v.length > 50) throw bad('Plantios demais (máximo 50)');
  const list = v.map((p: { id?: unknown; name?: unknown; area?: unknown }) => ({
    id: typeof p?.id === 'string' && p.id ? p.id : uuid(),
    name: text(p?.name, 2, 'Informe o nome do plantio'),
    area: ring(p?.area, 'do plantio'),
  }));
  const names = list.map((p) => p.name.toLocaleLowerCase('pt-BR'));
  const i = names.findIndex((n, j) => names.indexOf(n) !== j);
  if (i >= 0) throw bad(`Há dois plantios com o nome ${list[i].name}`);
  return list;
}

/**
 * Deixa os plantios do núcleo iguais à lista (como o servidor): atualiza os que já existem, cria os novos e remove
 * os que ficaram de fora. Um id de plantio de outro núcleo é recusado.
 */
async function syncPlantios(nucleoId: string, list: PlantioInput[], conn: Conn) {
  const own = new Set((await plantiosOf(nucleoId, conn)).map((p) => p.id));
  const marks = list.map(() => '?').join(',');
  const elsewhere = list.length
    ? await conn.getAllAsync<{ id: string }>(`SELECT id FROM plantios WHERE nucleo_id <> ? AND id IN (${marks})`, nucleoId, ...list.map((p) => p.id))
    : [];
  if (elsewhere.length) throw bad('Plantio inválido');
  const keep = new Set(list.map((p) => p.id));
  for (const id of own) if (!keep.has(id)) await conn.runAsync('DELETE FROM plantios WHERE id = ?', id);
  for (const p of list) {
    if (own.has(p.id)) await conn.runAsync('UPDATE plantios SET name = ?, area = ? WHERE id = ?', p.name, JSON.stringify(p.area), p.id);
    else
      await conn.runAsync(
        'INSERT INTO plantios (id, nucleo_id, name, area, created_at) VALUES (?, ?, ?, ?, ?)',
        p.id,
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
/** Núcleos com a região. Antes de entrar ("Criar conta"), a lista vem do servidor. */
async function nucleos(): Promise<Nucleo[]> {
  if (!sessionUserId) {
    try {
      return await request<Nucleo[]>('GET', '/nucleos');
    } catch (e) {
      if (!(e instanceof OfflineError)) throw e;
      // Sem internet: usa o que este celular já tem (pode estar vazio)
    }
  }
  const db = await getDb();
  const rows = await db.getAllAsync<
    NucleoRow & { r_country: string; r_number: number; r_name: string; r_ufs: string; r_places: string; r_created: string }
  >(
    `SELECT n.*, r.country AS r_country, r.number AS r_number, r.name AS r_name, r.ufs AS r_ufs, r.places AS r_places,
            r.created_at AS r_created
       FROM nucleos n JOIN regions r ON r.id = n.region_id`,
  );
  rows.sort(
    (a, b) =>
      compareRegions({ country: a.r_country, number: a.r_number }, { country: b.r_country, number: b.r_number }) ||
      a.name.localeCompare(b.name, 'pt-BR'),
  );
  return rows.map((n) => ({
    id: n.id,
    name: n.name,
    region: publicRegion({
      id: n.region_id,
      country: n.r_country,
      number: n.r_number,
      name: n.r_name,
      ufs: n.r_ufs,
      places: n.r_places,
      created_at: n.r_created,
    }),
  }));
}

async function regions(): Promise<RegionWithNucleos[]> {
  const db = await getDb();
  const u = await current();
  const own = isGeneral(u) ? null : await regionOfNucleo(ownNucleo(u));
  const regionRows = own
    ? await db.getAllAsync<RegionRow>('SELECT * FROM regions WHERE id = ?', own)
    : (await db.getAllAsync<RegionRow>('SELECT * FROM regions')).sort(compareRegions);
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

function regionCountry(v: unknown) {
  const c = normalizeCountry(String(v ?? ''));
  if (c.length < 2) throw bad('Informe o país da região');
  if (c.length > 40) throw bad('Nome do país muito longo');
  return c;
}

function regionNumber(v: unknown) {
  const n = Number(v);
  if (!Number.isInteger(n)) throw bad('Número inválido');
  if (n < 1) throw bad('O número da região começa em 1');
  if (n > 99) throw bad('Número muito alto');
  return n;
}

async function createRegion(body: {
  country?: string;
  number: number;
  name: string;
  ufs: string[];
  places?: string[];
}): Promise<RegionWithNucleos> {
  const db = await getDb();
  requireRole(await current(), 'COORDENADOR_GERAL');
  const country = regionCountry(body.country ?? BRAZIL);
  const number = regionNumber(body.number);
  const name = text(body.name, 2, 'Informe o nome da região');
  const ufs = regionUfs(country, body.ufs);
  const places = regionPlaces(country, body.places);
  const id = uuid();
  await db
    .runAsync(
      'INSERT INTO regions (id, country, number, name, ufs, places, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      country,
      number,
      name,
      JSON.stringify(ufs),
      JSON.stringify(places),
      now(),
    )
    .catch((e) => friendlySqlError(e, `Já existe a ${regionLabel(number, country)}`));
  await enqueue(db, {
    label: `Criar a ${regionLabel(number, country)}`,
    method: 'POST',
    path: '/regions',
    body: { id, country, number, name, ufs, places },
    entity: { table: 'regions', id },
  });
  return { ...publicRegion((await regionById(id))!), nucleos: [] };
}

async function updateRegion(
  id: string,
  body: Partial<{ country: string; number: number; name: string; ufs: string[]; places: string[] }>,
): Promise<Region> {
  const db = await getDb();
  requireRole(await current(), 'COORDENADOR_GERAL');
  const r = await regionById(id);
  if (!r) throw notFound('Região');
  const country = body.country !== undefined ? regionCountry(body.country) : r.country;
  const number = body.number !== undefined ? regionNumber(body.number) : r.number;
  const name = body.name !== undefined ? text(body.name, 2, 'Informe o nome da região') : r.name;
  const newUfs = body.country !== undefined || body.ufs !== undefined;
  const ufs = newUfs ? JSON.stringify(regionUfs(country, body.ufs ?? JSON.parse(r.ufs))) : r.ufs;
  const newPlaces = body.country !== undefined || body.places !== undefined;
  const places = newPlaces ? JSON.stringify(regionPlaces(country, body.places ?? JSON.parse(r.places || '[]'))) : r.places;
  await db
    .runAsync(
      'UPDATE regions SET country = ?, number = ?, name = ?, ufs = ?, places = ? WHERE id = ?',
      country,
      number,
      name,
      ufs,
      places,
      id,
    )
    .catch((e) => friendlySqlError(e, `Já existe a ${regionLabel(number, country)}`));
  const patch: Record<string, unknown> = {};
  if (body.country !== undefined) patch.country = country;
  if (body.number !== undefined) patch.number = number;
  if (body.name !== undefined) patch.name = name;
  if (newUfs) patch.ufs = JSON.parse(ufs);
  if (newPlaces) patch.places = JSON.parse(places);
  await enqueue(db, {
    label: `Editar a ${regionLabel(number, country)}`,
    method: 'PATCH',
    path: `/regions/${id}`,
    body: patch,
    entity: { table: 'regions', id },
  });
  return publicRegion((await regionById(id))!);
}

async function deleteRegion(id: string) {
  const db = await getDb();
  requireRole(await current(), 'COORDENADOR_GERAL');
  const { n } = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM nucleos WHERE region_id = ?', id))!;
  if (n > 0) throw new ApiError(409, 'Mova ou remova os núcleos desta região antes de removê-la');
  const r = await regionById(id);
  if (!r) throw notFound('Região');
  await db.runAsync('DELETE FROM regions WHERE id = ?', id);
  await enqueue(db, { label: `Remover a ${regionLabel(r.number, r.country)}`, method: 'DELETE', path: `/regions/${id}`, entity: { table: 'regions', id } });
}

/** O Coordenador Regional só cria e edita núcleos na própria região; o Geral, em qualquer uma. */
async function assertCanManageRegion(u: Me, regionId: string) {
  if (!isCoordinator(u)) throw new ApiError(403, 'Você não tem permissão para esta ação');
  if (isGeneral(u)) return;
  if ((await regionOfNucleo(ownNucleo(u))) !== regionId) throw new ApiError(403, 'Você só pode gerenciar núcleos da sua região');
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
      await enqueue(tx, {
        label: `Criar o núcleo ${name}`,
        method: 'POST',
        path: '/nucleos',
        body: { id, name, regionId: body.regionId, fertilizationPeriodMonths: period, area, plantios: list },
        entity: { table: 'nucleos', id },
      });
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
  const newArea = body.area !== undefined ? ring(body.area, 'do núcleo') : undefined;
  const area = newArea ? JSON.stringify(newArea) : n.area;
  const list = body.plantios !== undefined ? plantioList(body.plantios) : null;
  // Para o servidor, só o que mudou
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = name;
  if (regionId !== n.region_id) patch.regionId = regionId;
  if (body.fertilizationPeriodMonths !== undefined) patch.fertilizationPeriodMonths = period;
  if (newArea) patch.area = newArea;
  if (list) patch.plantios = list;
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
      if (Object.keys(patch).length) {
        await enqueue(tx, {
          label: `Editar o núcleo ${name}`,
          method: 'PATCH',
          path: `/nucleos/${id}`,
          body: patch,
          entity: { table: 'nucleos', id },
        });
      }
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
  await enqueue(db, { label: `Remover o núcleo ${n.name}`, method: 'DELETE', path: `/nucleos/${id}`, entity: { table: 'nucleos', id } });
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

/** Colunas da planta → campos que a API recebe (o plantio o servidor calcula de novo pelo local). */
const PLANT_API: Record<string, string> = {
  species: 'species',
  planter_name: 'planterName',
  monitor_id: 'monitorId',
  planted_at: 'plantedAt',
  photo_url: 'photoUrl',
  address: 'address',
  latitude: 'latitude',
  longitude: 'longitude',
};
function plantBody(fields: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) if (PLANT_API[k]) out[PLANT_API[k]] = v;
  return out;
}

async function createPlant(body: PlantInput) {
  const db = await getDb();
  const u = await current();
  const nucleoId = ownNucleo(u);
  const fields = plantFields(body, false);
  if (fields.monitor_id && !(await userRow(String(fields.monitor_id)))) throw bad('Monitor inválido');
  const id = uuid();
  const at = now();
  const plantio_id = plantioAt(await plantiosOf(nucleoId), fields.latitude, fields.longitude);
  const cols = { id, ...fields, nucleo_id: nucleoId, plantio_id, created_by_id: u.id, created_at: at, updated_at: at };
  const keys = Object.keys(cols);
  const first = body.initialFertilization
    ? {
        id: uuid(),
        type: (body.initialFertilization.type ?? '').trim() || 'Não informado',
        date: body.initialFertilization.date ? date(body.initialFertilization.date) : at,
      }
    : null;
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.runAsync(`INSERT INTO plants (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(cols));
    if (first) {
      await tx.runAsync(
        'INSERT INTO fertilizations (id, plant_id, type, date, registered_by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        first.id,
        id,
        first.type,
        first.date,
        u.id,
        at,
      );
    }
    await enqueue(tx, {
      label: `Cadastrar ${fields.species}`,
      method: 'POST',
      path: '/plants',
      body: { id, ...plantBody(fields), ...(first ? { initialFertilization: first } : {}) },
      entity: { table: 'plants', id },
    });
  });
  return plantOr404(id, nucleoId);
}

async function updatePlant(id: string, body: Partial<PlantInput>) {
  const db = await getDb();
  const nucleoId = ownNucleo(await current());
  const before = await plantOr404(id, nucleoId);
  const fields = plantFields(body, true);
  // Local mudou: a planta pode ter mudado de plantio
  if ('latitude' in fields || 'longitude' in fields) {
    const lat = 'latitude' in fields ? fields.latitude : before.latitude;
    const lon = 'longitude' in fields ? fields.longitude : before.longitude;
    fields.plantio_id = plantioAt(await plantiosOf(nucleoId), lat, lon);
  }
  const keys = Object.keys(fields);
  if (keys.length) {
    await db.runAsync(
      `UPDATE plants SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
      ...Object.values(fields),
      now(),
      id,
    );
    // Só os campos alterados: se outra pessoa mudou outro campo, as duas mudanças ficam
    await enqueue(db, {
      label: `Editar ${fields.species ?? before.species}`,
      method: 'PATCH',
      path: `/plants/${id}`,
      body: plantBody(fields),
      entity: { table: 'plants', id },
    });
    // Foto trocada: apaga a antiga do armazenamento
    if ('photo_url' in fields && fields.photo_url !== before.photoUrl) removePhoto(before.photoUrl);
  }
  return plantOr404(id, nucleoId);
}

async function finishPlant(id: string, reason: string, description?: string) {
  const db = await getDb();
  const nucleoId = ownNucleo(await current());
  const p = await plantOr404(id, nucleoId);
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
  await enqueue(db, {
    label: `Finalizar ${p.species}`,
    method: 'POST',
    path: `/plants/${id}/finish`,
    body: { reason: why, ...(description ? { description } : {}), finishedAt: at },
    entity: { table: 'plants', id },
  });
  return plantOr404(id, nucleoId);
}

async function fertilize(id: string, type: string, when?: string) {
  const db = await getDb();
  const u = await current();
  const nucleoId = ownNucleo(u);
  const p = await plantOr404(id, nucleoId);
  if (p.status === 'FINALIZADA') throw bad('Esta planta já foi finalizada');
  const kind = text(type, 1, 'Informe o tipo do adubo');
  const at = now();
  const fid = uuid();
  const day = when ? date(when) : at;
  await db.runAsync(
    'INSERT INTO fertilizations (id, plant_id, type, date, registered_by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    fid,
    id,
    kind,
    day,
    u.id,
    at,
  );
  await enqueue(db, {
    label: `Adubar ${p.species}`,
    method: 'POST',
    path: `/plants/${id}/fertilizations`,
    body: { id: fid, type: kind, date: day },
    entity: { table: 'fertilizations', id: fid },
  });
  return plantOr404(id, nucleoId);
}

async function deletePlant(id: string) {
  const db = await getDb();
  const p = await plantOr404(id, ownNucleo(await current()));
  await db.runAsync('DELETE FROM plants WHERE id = ?', id);
  await enqueue(db, { label: `Remover ${p.species}`, method: 'DELETE', path: `/plants/${id}`, entity: { table: 'plants', id } });
  removePhoto(p.photoUrl);
}

/* ---------- Usuários ---------- */
/** O Regional só gerencia pessoas de núcleos da própria região e não define Coordenador Geral. */
async function assertCanManage(u: Me, target: { nucleoId?: string | null; role?: string }) {
  if (isGeneral(u)) return;
  if (target.role === 'COORDENADOR_GERAL') throw new ApiError(403, 'Só o Coordenador Geral define esse cargo');
  if (target.nucleoId && (await regionOfNucleo(target.nucleoId).catch(() => null)) !== (await regionOfNucleo(ownNucleo(u)))) {
    throw new ApiError(403, 'Você só pode gerenciar pessoas da sua região');
  }
}

async function users(q = '') {
  const db = await getDb();
  const u = await current();
  let list = await db.getAllAsync<UserRow>('SELECT * FROM users ORDER BY name COLLATE NOCASE');
  if (!isGeneral(u)) {
    const region = await regionOfNucleo(ownNucleo(u));
    const ids = new Set((await db.getAllAsync<{ id: string }>('SELECT id FROM nucleos WHERE region_id = ?', region)).map((r) => r.id));
    list = list.filter((x) => x.nucleo_id !== null && ids.has(x.nucleo_id));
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
        (x.nucleo_id !== null && nucleoMatch.has(x.nucleo_id)) ||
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

/** `nucleoId` nulo só para Coordenador Geral. */
type UserBody = { name: string; email: string; role: Role; nucleoId: string | null; password: string; avatarUrl?: string | null };

/**
 * Pessoas são cadastradas, editadas e removidas direto no servidor (senha e e-mail único), então exigem internet.
 * As regras de permissão são conferidas aqui antes, para a mensagem sair na hora.
 */
async function createUser(body: UserBody) {
  const u = await current();
  requireRole(u, 'COORDENADOR_GERAL', 'COORDENADOR_REGIONAL');
  const name = text(body.name, 2, 'Informe o nome');
  const mail = email(body.email);
  const r = role(body.role);
  if (r !== 'COORDENADOR_GERAL' && !body.nucleoId) throw bad('Selecione um núcleo');
  const pw = password(body.password);
  await assertCanManage(u, { nucleoId: body.nucleoId, role: r });
  const created = await online('cadastrar pessoas', async () =>
    request<ServerUser>('POST', '/users', {
      body: { name, email: mail, role: r, nucleoId: body.nucleoId || null, password: pw, avatarUrl: await toServerPhoto(body.avatarUrl) },
    }),
  );
  const row = await exclusive(() => saveServerUser(created));
  notifyLocalChange();
  return publicUser(row);
}

/** O próprio usuário edita seus dados; só o coordenador muda cargo e núcleo ou edita outras pessoas. */
async function updateUser(id: string, body: Partial<UserBody>) {
  const u = await current();
  const isSelf = u.id === id;
  if (!isSelf && !isCoordinator(u)) throw new ApiError(403, 'Você não tem permissão para esta ação');
  const target = await userRow(id);
  if (!target) throw notFound('Usuário');

  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = text(body.name, 2, 'Informe o nome');
  if (body.email !== undefined) patch.email = email(body.email);
  if (body.password) patch.password = password(body.password);
  if (isCoordinator(u)) {
    if (body.role !== undefined) patch.role = role(body.role);
    if (body.nucleoId !== undefined) patch.nucleoId = body.nucleoId || null;
    if (!isSelf) await assertCanManage(u, { nucleoId: target.nucleo_id, role: target.role });
    await assertCanManage(u, { nucleoId: body.nucleoId, role: body.role === target.role ? undefined : body.role });
    const finalRole = (patch.role as Role | undefined) ?? target.role;
    const finalNucleo = 'nucleoId' in patch ? patch.nucleoId : target.nucleo_id;
    if (finalRole !== 'COORDENADOR_GERAL' && !finalNucleo) throw bad('Selecione um núcleo');
  }
  const saved = await online('editar pessoas', async () => {
    if (body.avatarUrl !== undefined) patch.avatarUrl = await toServerPhoto(body.avatarUrl || null);
    return request<ServerUser>('PATCH', `/users/${id}`, { body: patch });
  });
  const row = await exclusive(() => saveServerUser(saved));
  if (row.avatar_url !== target.avatar_url) removePhoto(target.avatar_url);
  // O cargo ou o núcleo podem ter mudado o que esta pessoa vê: sincroniza logo
  notifyLocalChange();
  return publicUser(row);
}

async function deleteUser(id: string) {
  const u = await current();
  requireRole(u, 'COORDENADOR_GERAL', 'COORDENADOR_REGIONAL');
  if (u.id === id) throw bad('Você não pode remover a si mesmo');
  const target = await userRow(id);
  if (!target) throw notFound('Usuário');
  await assertCanManage(u, { nucleoId: target.nucleo_id, role: target.role });
  await online('remover pessoas', () => request('DELETE', `/users/${id}`));
  await exclusive(async () => {
    const db = await getDb();
    await db.runAsync('DELETE FROM users WHERE id = ?', id);
  });
  removePhoto(target.avatar_url);
  notifyLocalChange();
}

/* ---------- Preferências, bugs e fotos ---------- */
async function preferences() {
  const u = await current();
  const row = (await userRow(u.id))!;
  const n = u.nucleoId ? await nucleoById(u.nucleoId) : null;
  return { theme: row.theme, fertilizationPeriodMonths: n?.fertilization_period_months ?? 3 };
}

async function setTheme(theme: 'CLARO' | 'ESCURO') {
  const db = await getDb();
  const u = await current();
  if (theme !== 'CLARO' && theme !== 'ESCURO') throw bad('Tema inválido');
  await db.runAsync('UPDATE users SET theme = ? WHERE id = ?', theme, u.id);
  await enqueue(db, { label: 'Mudar o tema', method: 'PUT', path: '/preferences/theme', body: { theme }, entity: { table: 'users', id: u.id } });
  return { theme };
}

async function setFertilizationPeriod(m: number) {
  const db = await getDb();
  const nucleoId = ownNucleo(await current());
  const value = months(m);
  await db.runAsync('UPDATE nucleos SET fertilization_period_months = ? WHERE id = ?', value, nucleoId);
  await enqueue(db, {
    label: `Período de adubamento: ${value} meses`,
    method: 'PUT',
    path: '/preferences/fertilization-period',
    body: { months: value },
    entity: { table: 'nucleos', id: nucleoId },
  });
  return { fertilizationPeriodMonths: value };
}

async function reportBug(description: string) {
  const db = await getDb();
  const u = await current();
  const desc = text(description, 10, 'Descreva o bug com mais detalhes');
  const id = uuid();
  await db.runAsync('INSERT INTO bug_reports (id, description, user_id, created_at) VALUES (?, ?, ?, ?)', id, desc, u.id, now());
  await enqueue(db, { label: 'Reportar bug', method: 'POST', path: '/bugs', body: { id, description: desc } });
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

/** Gravação local + fila: uma por vez, sem se misturar com o que a sincronização grava. */
const locked =
  <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
  (...args: A) =>
    exclusive(() => fn(...args));

export const localApi = {
  login,
  register,
  logout,
  me,
  nucleos,
  regions,
  createRegion: locked(createRegion),
  updateRegion: locked(updateRegion),
  deleteRegion: locked(deleteRegion),
  createNucleo: locked(createNucleo),
  updateNucleo: locked(updateNucleo),
  deleteNucleo: locked(deleteNucleo),
  areas,
  dashboard,
  nucleoStats,
  plants,
  plant,
  createPlant: locked(createPlant),
  updatePlant: locked(updatePlant),
  finishPlant: locked(finishPlant),
  fertilize: locked(fertilize),
  deletePlant: locked(deletePlant),
  users,
  user,
  userStats,
  createUser,
  updateUser,
  deleteUser,
  preferences,
  setTheme: locked(setTheme),
  setFertilizationPeriod: locked(setFertilizationPeriod),
  reportBug: locked(reportBug),
  upload,
};
