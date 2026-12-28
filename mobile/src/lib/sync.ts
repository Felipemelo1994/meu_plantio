import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { bumpDataVersion } from './dataVersion';
import { getDb, getMeta, setMeta } from './local/db';
import { ApiError } from './local/errors';
import { exclusive, onLocalChange } from './local/outbox';
import { toLocalPhoto, withServerPhotos } from './local/photos';
import { renewSession } from './local/service';
import { BRAZIL } from './regions';
import { API_URL, isTransient, OfflineError, remoteToken, request, setRemoteToken } from './remote';
import { session } from './session';

/**
 * Sincronização com o servidor. O app grava tudo no celular e põe cada alteração numa fila (local/outbox.ts).
 * Aqui:
 * 1. **Envia** a fila na ordem, pelas rotas de sempre da API, com `Idempotency-Key` (reenviar não duplica).
 *    Fotos do celular sobem antes, e o pedido leva o endereço delas no servidor.
 *    - sem internet / servidor fora do ar: para e tenta depois (a fila fica);
 *    - recusada (ex.: nome repetido): sai da fila, vai para a lista de falhas e o app busca tudo de novo;
 *    - sessão vencida (401): pede para entrar de novo, sem perder a fila.
 * 2. **Busca** o que mudou no servidor desde a última vez (`GET /sync/pull?since=<cursor>`) e grava no celular,
 *    sem passar por cima do que ainda está na fila. Na primeira vez, ou se o cargo/núcleo mudou, busca tudo.
 *
 * Quando: ao entrar, ao voltar para o app, logo depois de cada alteração, a cada 5 minutos com o app aberto e,
 * sem conexão e com pendências, a cada 30 segundos.
 */

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'auth' | 'error';

export interface SyncFailure {
  id: string;
  label: string;
  message: string;
  at: string;
}

export interface SyncState {
  status: SyncStatus;
  /** Alterações na fila, ainda não enviadas. */
  pending: number;
  /** Alterações que o servidor recusou (as mais recentes primeiro). */
  failures: SyncFailure[];
  lastSyncAt: string | null;
  message: string | null;
}

let state: SyncState = { status: 'off', pending: 0, failures: [], lastSyncAt: null, message: null };
const listeners = new Set<() => void>();

function update(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Situação da sincronização, para a interface. */
export function useSyncState() {
  return useSyncExternalStore(subscribe, () => state);
}

/* ---------- Agenda ---------- */
const RETRY_OFFLINE_MS = 30_000;
const RETRY_ERROR_MS = 2 * 60_000;
const EVERY_MS = 5 * 60_000;

let active = false;
let stops: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;
let wantFull = false;

/** Liga a sincronização (depois de entrar). */
export function startSync() {
  if (active) return;
  active = true;
  stops.push(
    onLocalChange(() => {
      // A contagem sai depois que a gravação local termina (ela roda dentro de `exclusive`)
      void exclusive(refreshCounts).catch(() => {});
      requestSync(1500);
    }),
  );
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') requestSync(0);
  });
  stops.push(() => sub.remove());
  const tick = setInterval(() => {
    if (AppState.currentState === 'active') requestSync(0);
  }, EVERY_MS);
  stops.push(() => clearInterval(tick));
  void refreshCounts();
  requestSync(0);
}

/** Desliga (ao sair). A fila fica no celular. */
export function stopSync() {
  active = false;
  stops.forEach((fn) => fn());
  stops = [];
  if (timer) clearTimeout(timer);
  timer = null;
  update({ status: 'off', message: null });
}

/** Pede uma sincronização daqui a pouco (várias alterações seguidas viram um envio só). */
export function requestSync(delayMs = 1500) {
  if (!active) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow();
  }, delayMs);
}

/** Sincroniza agora. `full` busca tudo de novo do servidor. Se já estiver rodando, roda outra vez no fim. */
export function syncNow(opts: { full?: boolean } = {}): Promise<void> {
  if (opts.full) wantFull = true;
  if (running) {
    again = true;
    return running;
  }
  const full = wantFull;
  wantFull = false;
  running = run(full).finally(() => {
    running = null;
    if (again) {
      again = false;
      if (active) void syncNow();
    }
  });
  return running;
}

/* ---------- Uma rodada ---------- */
async function run(forceFull: boolean) {
  if (!API_URL) {
    update({ status: 'off', message: 'Servidor não configurado neste app' });
    return;
  }
  update({ status: 'syncing', message: null });
  try {
    if (!remoteToken() && !(await renewSession())) {
      update({ status: 'auth', message: 'Entre de novo (com internet) para enviar as alterações deste celular.' });
      return;
    }
    const rejected = await push();
    const cursor = Number(await getMeta('cursor')) || 0;
    let full = forceFull || rejected > 0 || !cursor;
    let data = await pull(full ? 0 : cursor);
    // Cargo, núcleo ou região mudaram: o que esta pessoa vê mudou, busca tudo
    const scopeKey = await getMeta('scopeKey');
    if (!full && scopeKey && data.scopeKey !== scopeKey) {
      full = true;
      data = await pull(0);
    }
    setRemoteToken(data.token);
    await session.saveJwt(data.token);
    const changed = await apply(data, full);
    const at = new Date().toISOString();
    await setMeta('lastSyncAt', at);
    update({ status: 'idle', lastSyncAt: at, message: null });
    if (changed) bumpDataVersion();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      setRemoteToken(null);
      update({ status: 'auth', message: 'Sua sessão no servidor venceu. Entre de novo para enviar as alterações.' });
    } else if (isTransient(e)) {
      update({ status: 'offline', message: e instanceof OfflineError ? 'Sem conexão com o servidor' : (e as Error).message });
    } else {
      update({ status: 'error', message: e instanceof Error ? e.message : 'Não foi possível sincronizar' });
    }
  } finally {
    await refreshCounts();
    if (active && state.pending > 0) {
      if (state.status === 'offline') requestSync(RETRY_OFFLINE_MS);
      else if (state.status === 'error') requestSync(RETRY_ERROR_MS);
    }
  }
}

type OutboxRow = { seq: number; id: string; label: string; method: string; path: string; body: string | null };

/** Envia a fila na ordem. Devolve quantas alterações o servidor recusou. */
async function push() {
  const db = await getDb();
  let rejected = 0;
  for (;;) {
    const op = await db.getFirstAsync<OutboxRow>('SELECT seq, id, label, method, path, body FROM outbox ORDER BY seq LIMIT 1');
    if (!op) break;
    try {
      const body = op.body ? await withServerPhotos(JSON.parse(op.body)) : undefined;
      await request(op.method, op.path, { body, key: op.id });
    } catch (e) {
      // Apagar o que já não existe no servidor: deu certo do mesmo jeito
      const gone = e instanceof ApiError && e.status === 404 && op.method === 'DELETE';
      if (!gone) {
        const message = e instanceof Error ? e.message : 'Erro ao enviar';
        // Só o servidor recusando (4xx) tira a alteração da fila; sem rede, sessão vencida ou erro no app, ela espera
        if (!(e instanceof ApiError) || isTransient(e) || e.status === 401) {
          await exclusive(() => db.runAsync('UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE seq = ?', message, op.seq));
          throw e;
        }
        await exclusive(() =>
          db.runAsync('INSERT OR REPLACE INTO sync_failures (id, label, message, at) VALUES (?, ?, ?, ?)', op.id, op.label, message, new Date().toISOString()),
        );
        rejected++;
      }
    }
    await exclusive(() => db.runAsync('DELETE FROM outbox WHERE seq = ?', op.seq));
    update({ pending: Math.max(0, state.pending - 1) });
  }
  return rejected;
}

const TABLES = ['regions', 'nucleos', 'plantios', 'users', 'plants', 'fertilizations'] as const;
type Table = (typeof TABLES)[number];
type Row = Record<string, unknown> & { id: string };

interface PullResponse {
  cursor: number;
  full: boolean;
  scopeKey: string;
  token: string;
  changes: Record<Table, Row[]>;
  removed: Record<Table, string[]>;
}

const pull = (since: number) => request<PullResponse>('GET', `/sync/pull?since=${since}`, { timeoutMs: 60_000 });

/** Colunas de cada tabela do celular (as mesmas que o servidor manda). */
const COLUMNS: Record<Table, string[]> = {
  regions: ['id', 'country', 'number', 'name', 'ufs', 'places', 'created_at'],
  nucleos: ['id', 'name', 'region_id', 'fertilization_period_months', 'area', 'created_at'],
  plantios: ['id', 'nucleo_id', 'name', 'area', 'created_at'],
  users: ['id', 'name', 'email', 'role', 'avatar_url', 'theme', 'nucleo_id', 'created_at', 'updated_at'],
  plants: [
    'id',
    'species',
    'planter_name',
    'monitor_id',
    'planted_at',
    'photo_url',
    'address',
    'latitude',
    'longitude',
    'status',
    'finished_at',
    'finish_reason',
    'finish_description',
    'nucleo_id',
    'plantio_id',
    'created_by_id',
    'created_at',
    'updated_at',
  ],
  fertilizations: ['id', 'plant_id', 'type', 'date', 'registered_by_id', 'created_at'],
};
/**
 * Colunas únicas no celular (juntas). Uma linha local com os mesmos valores e outro id (ex.: criada aqui e recusada
 * pelo servidor, ou números trocados entre regiões) sai antes de gravar a do servidor, que prevalece.
 */
const UNIQUE_COLUMNS: Partial<Record<Table, string[]>> = { regions: ['country', 'number'], nucleos: ['name'] };
/** Guardadas como texto JSON no SQLite. */
const JSON_COLUMNS = new Set(['ufs', 'places', 'area']);
const PHOTO_COLUMNS = new Set(['photo_url', 'avatar_url']);

/**
 * Grava no celular o que veio do servidor, numa transação. Linhas com alteração ainda na fila ficam como estão
 * (a alteração vai chegar ao servidor e voltar). Devolve se algo mudou.
 */
async function apply(data: PullResponse, full: boolean) {
  const db = await getDb();
  const owner = await getMeta('owner');
  let changed = false;
  await exclusive(() =>
    // Conexão própria, sem checar chaves estrangeiras (a ordem das linhas não importa); os órfãos saem no fim
    db.withExclusiveTransactionAsync(async (tx) => {
      const pending = new Set(
        (await tx.getAllAsync<{ entity_id: string }>('SELECT entity_id FROM outbox WHERE entity_id IS NOT NULL')).map((r) => r.entity_id),
      );
      for (const table of TABLES) {
        const cols = COLUMNS[table];
        const sql =
          `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ` +
          `ON CONFLICT(id) DO UPDATE SET ${cols
            .filter((c) => c !== 'id')
            .map((c) => `${c} = excluded.${c}`)
            .join(', ')}`;
        for (const row of data.changes[table] ?? []) {
          if (pending.has(row.id)) continue;
          // Servidor sem o país das regiões (versão anterior): todas são do Brasil
          if (table === 'regions' && row.country == null) row.country = BRAZIL;
          // Servidor sem os lugares das regiões (versão anterior): nenhum
          if (table === 'regions' && row.places == null) row.places = [];
          const unique = UNIQUE_COLUMNS[table];
          if (unique && unique.every((c) => row[c] != null)) {
            await tx.runAsync(
              `DELETE FROM ${table} WHERE ${unique.map((c) => `${c} = ?`).join(' AND ')} AND id <> ?`,
              ...unique.map((c) => row[c] as string | number),
              row.id,
            );
          }
          const values: (string | number | null)[] = [];
          for (const c of cols) {
            const v = row[c];
            if (v === undefined || v === null) values.push(null);
            else if (JSON_COLUMNS.has(c)) values.push(JSON.stringify(v));
            else if (PHOTO_COLUMNS.has(c)) values.push(await toLocalPhoto(String(v), tx));
            else values.push(v as string | number);
          }
          await tx.runAsync(sql, ...values);
          changed = true;
        }
      }
      for (const table of [...TABLES].reverse()) {
        // Tudo de novo: some o que o servidor não mandou. Só as novidades: some o que foi apagado lá.
        const gone = full
          ? (() => {
              const keep = new Set((data.changes[table] ?? []).map((r) => r.id));
              return (ids: string[]) => ids.filter((id) => !keep.has(id));
            })()
          : () => data.removed[table] ?? [];
        const local = full ? (await tx.getAllAsync<{ id: string }>(`SELECT id FROM ${table}`)).map((r) => r.id) : [];
        for (const id of gone(local)) {
          if (pending.has(id) || (table === 'users' && id === owner)) continue;
          if ((await tx.runAsync(`DELETE FROM ${table} WHERE id = ?`, id)).changes) changed = true;
        }
      }
      // Sem pai (ex.: núcleo que saiu do que a pessoa vê): sai junto
      await tx.execAsync(`
        DELETE FROM nucleos WHERE region_id NOT IN (SELECT id FROM regions);
        DELETE FROM plantios WHERE nucleo_id NOT IN (SELECT id FROM nucleos);
        DELETE FROM plants WHERE nucleo_id NOT IN (SELECT id FROM nucleos);
        UPDATE plants SET plantio_id = NULL WHERE plantio_id IS NOT NULL AND plantio_id NOT IN (SELECT id FROM plantios);
        DELETE FROM fertilizations WHERE plant_id NOT IN (SELECT id FROM plants);
      `);
      await setMeta('cursor', String(data.cursor), tx);
      await setMeta('scopeKey', data.scopeKey, tx);
    }),
  );
  return changed;
}

/* ---------- Para a interface ---------- */
async function refreshCounts() {
  const db = await getDb();
  const { n } = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox'))!;
  const failures = await db.getAllAsync<SyncFailure>('SELECT id, label, message, at FROM sync_failures ORDER BY at DESC LIMIT 50');
  update({ pending: n, failures, lastSyncAt: await getMeta('lastSyncAt') });
}

/** Alterações ainda não enviadas (o que aparece em "aguardando envio"). */
export async function pendingChanges() {
  const db = await getDb();
  return db.getAllAsync<{ id: string; label: string; created_at: string; last_error: string | null }>(
    'SELECT id, label, created_at, last_error FROM outbox ORDER BY seq',
  );
}

export async function pendingCount() {
  const db = await getDb();
  return (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox'))!.n;
}

/** Tira as falhas da lista (a pessoa já viu). */
export async function clearFailures() {
  const db = await getDb();
  await db.runAsync('DELETE FROM sync_failures');
  await refreshCounts();
}
