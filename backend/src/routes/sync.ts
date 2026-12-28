import { Router } from 'express';
import { pool } from '../db';
import { isGeneral, ownNucleo, regionOfNucleo, visibleNucleoIds } from '../lib/scope';
import { currentUser, requireAuth, signToken, type AuthUser } from '../middleware/auth';

/**
 * Sincronização do app, que funciona sem internet: ele grava no próprio celular, envia a fila de alterações pelas
 * rotas de sempre (com `Idempotency-Key`) e depois pede aqui o que mudou no servidor desde a última vez.
 *
 * Cada linha tem um número (`sync_seq`) que cresce a cada gravação, na ordem dos commits (ver drizzle/0004_sync.sql).
 * O app guarda o maior número que já recebeu (`cursor`) e pede `?since=<cursor>`; `since=0` manda tudo.
 */
export const syncRouter = Router();
syncRouter.use(requireAuth);

const TABLES = ['regions', 'nucleos', 'plantios', 'users', 'plants', 'fertilizations'] as const;
type Table = (typeof TABLES)[number];

/** Colunas enviadas ao app (os mesmos nomes das tabelas do SQLite dele). Senhas nunca saem. */
const COLUMNS: Record<Table, string> = {
  regions: 'id, country, number, name, ufs, places, created_at',
  nucleos: 'id, name, region_id, fertilization_period_months, area, created_at',
  plantios: 'id, nucleo_id, name, area, created_at',
  users: 'id, name, email, role, avatar_url, theme, nucleo_id, created_at, updated_at',
  plants:
    'id, species, planter_name, monitor_id, planted_at, photo_url, address, latitude, longitude, status, finished_at, ' +
    'finish_reason, finish_description, nucleo_id, plantio_id, created_by_id, created_at, updated_at',
  fertilizations: 'id, plant_id, type, date, registered_by_id, created_at',
};

/**
 * O que vai para o celular de cada cargo, com as mesmas regras das telas:
 * - Coordenador Geral: tudo;
 * - Regional e Monitor: a própria região e os núcleos dela, e as pessoas desses núcleos (como em GET /users);
 *   plantas e plantios só dos núcleos que ele vê (Regional: os da região; Monitor: o dele).
 */
type SyncScope =
  | { kind: 'all' }
  | { kind: 'limited'; regionId: string; regionNucleos: string[]; plantNucleos: string[] };

async function syncScope(u: AuthUser): Promise<SyncScope> {
  if (isGeneral(u)) return { kind: 'all' };
  const own = ownNucleo(u);
  const regionId = await regionOfNucleo(own);
  const regionNucleos = (await visibleNucleoIds({ kind: 'region', regionId })) ?? [];
  return { kind: 'limited', regionId, regionNucleos, plantNucleos: u.role === 'COORDENADOR_REGIONAL' ? regionNucleos : [own] };
}

/** Condição SQL "está no escopo" para a tabela (os valores entram em `params`). */
function inScope(table: Table, s: SyncScope, params: unknown[]): string {
  if (s.kind === 'all') return 'TRUE';
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  switch (table) {
    case 'regions':
      return `id = ${p(s.regionId)}`;
    case 'nucleos':
      return `region_id = ${p(s.regionId)}`;
    case 'users':
      return `nucleo_id = ANY(${p(s.regionNucleos)}::uuid[])`;
    case 'plantios':
    case 'plants':
      return `nucleo_id = ANY(${p(s.plantNucleos)}::uuid[])`;
    case 'fertilizations':
      return `plant_id IN (SELECT id FROM plants WHERE nucleo_id = ANY(${p(s.plantNucleos)}::uuid[]))`;
  }
}

/**
 * GET /sync/pull?since=N →
 * - `changes`: linhas novas ou alteradas depois de N, no escopo (com `since=0`, todas as do escopo; `full: true`);
 * - `removed`: ids apagados depois de N, ou que saíram do escopo (o app apaga a cópia, se tiver);
 * - `cursor`: o número para o próximo pedido;
 * - `scopeKey`: muda quando o cargo, o núcleo ou a região da pessoa mudam (o app pede tudo de novo);
 * - `token`: sessão renovada, para quem sincroniza não precisar entrar de novo.
 */
syncRouter.get('/pull', async (req, res) => {
  const me = currentUser(req);
  const since = Math.max(0, Math.floor(Number(req.query.since) || 0));
  const scope = await syncScope(me);
  const changes = {} as Record<Table, Record<string, unknown>[]>;
  const removed = {} as Record<Table, string[]>;

  const client = await pool.connect();
  let cursor = 0;
  try {
    // Uma foto só do banco: as linhas e o cursor batem entre si
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    for (const table of TABLES) {
      const params: unknown[] = since ? [since] : [];
      const cond = inScope(table, scope, params);
      if (!since) {
        changes[table] = (await client.query(`SELECT ${COLUMNS[table]} FROM ${table} WHERE ${cond}`, params)).rows;
        removed[table] = [];
        continue;
      }
      const rows = (
        await client.query<Record<string, unknown> & { _in: boolean }>(
          `SELECT ${COLUMNS[table]}, (${cond}) AS _in FROM ${table} WHERE sync_seq > $1`,
          params,
        )
      ).rows;
      changes[table] = [];
      removed[table] = [];
      for (const { _in, ...row } of rows) {
        if (_in) changes[table].push(row);
        else removed[table].push(row.id as string);
      }
    }
    if (since) {
      const gone = await client.query<{ table_name: Table; row_id: string }>(
        'SELECT table_name, row_id FROM sync_deletions WHERE seq > $1 ORDER BY seq',
        [since],
      );
      for (const d of gone.rows) removed[d.table_name]?.push(d.row_id);
    }
    const max = await client.query<{ cursor: string }>(
      `SELECT GREATEST(${[...TABLES.map((t) => `(SELECT max(sync_seq) FROM ${t})`), '(SELECT max(seq) FROM sync_deletions)']
        .map((q) => `COALESCE(${q}, 0)`)
        .join(', ')}) AS cursor`,
    );
    cursor = Number(max.rows[0].cursor);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }

  res.json({
    cursor,
    full: !since,
    scopeKey: `${me.role}:${me.nucleoId ?? '-'}:${scope.kind === 'limited' ? scope.regionId : '-'}`,
    token: signToken({ id: me.id, role: me.role, nucleoId: me.nucleoId }),
    changes,
    removed,
  });
});
