import * as SQLite from 'expo-sqlite';
import { Directory, Paths } from 'expo-file-system';

/**
 * Banco do app no armazenamento interno do celular (SQLite): uma cópia dos dados que a pessoa vê no servidor
 * (regiões, núcleos, plantios, usuários, plantas e adubamentos), mais a fila do que foi feito sem internet.
 * O app lê e grava aqui, sem esperar a rede; sync.ts envia a fila e traz o que mudou no servidor.
 *
 * Usuários aparecem sem senha, e as colunas que apontam para usuários não têm chave estrangeira: uma planta pode
 * ter sido cadastrada por alguém de fora do que esta pessoa enxerga.
 */
const VERSION = '4';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS regions (
  id TEXT PRIMARY KEY NOT NULL,
  country TEXT NOT NULL DEFAULT 'Brasil',
  number INTEGER NOT NULL,
  name TEXT NOT NULL,
  ufs TEXT NOT NULL,
  places TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  UNIQUE (country, number)
);
CREATE TABLE IF NOT EXISTS nucleos (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  region_id TEXT NOT NULL REFERENCES regions(id),
  fertilization_period_months INTEGER NOT NULL DEFAULT 3,
  area TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plantios (
  id TEXT PRIMARY KEY NOT NULL,
  nucleo_id TEXT NOT NULL REFERENCES nucleos(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  area TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plantios_nucleo_idx ON plantios (nucleo_id);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'MONITOR',
  avatar_url TEXT,
  theme TEXT NOT NULL DEFAULT 'ESCURO',
  nucleo_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plants (
  id TEXT PRIMARY KEY NOT NULL,
  species TEXT NOT NULL,
  planter_name TEXT NOT NULL,
  monitor_id TEXT,
  planted_at TEXT NOT NULL,
  photo_url TEXT,
  address TEXT,
  latitude REAL,
  longitude REAL,
  status TEXT NOT NULL DEFAULT 'ATIVA',
  finished_at TEXT,
  finish_reason TEXT,
  finish_description TEXT,
  nucleo_id TEXT NOT NULL REFERENCES nucleos(id),
  plantio_id TEXT REFERENCES plantios(id) ON DELETE SET NULL,
  created_by_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plants_nucleo_status_idx ON plants (nucleo_id, status);
CREATE TABLE IF NOT EXISTS fertilizations (
  id TEXT PRIMARY KEY NOT NULL,
  plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  registered_by_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS fertilizations_plant_date_idx ON fertilizations (plant_id, date);
CREATE TABLE IF NOT EXISTS bug_reports (
  id TEXT PRIMARY KEY NOT NULL,
  description TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- Fila do que foi feito no celular e ainda não chegou ao servidor (pedidos à API, na ordem)
CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  body TEXT,
  entity_table TEXT,
  entity_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL
);
-- Fotos do celular já enviadas ao servidor (o app continua mostrando o arquivo local)
CREATE TABLE IF NOT EXISTS uploads (
  local_uri TEXT PRIMARY KEY NOT NULL,
  remote_url TEXT NOT NULL UNIQUE
);
-- Alterações que o servidor recusou (ex.: nome repetido), para mostrar à pessoa
CREATE TABLE IF NOT EXISTS sync_failures (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  message TEXT NOT NULL,
  at TEXT NOT NULL
);
`;

/** Tabelas de dados, das que dependem das outras para as de que elas dependem (ordem de apagar). */
const DATA_TABLES = ['bug_reports', 'fertilizations', 'plants', 'users', 'plantios', 'nucleos', 'regions'];

/** Pasta das fotos (plantas e perfis) no armazenamento interno do app. */
export function photosDir() {
  const dir = new Directory(Paths.document, 'photos');
  dir.create({ idempotent: true, intermediates: true });
  return dir;
}

let ready: Promise<SQLite.SQLiteDatabase> | null = null;

/** Abre o banco (uma vez). Bancos da versão antiga (só no celular) são recriados vazios: os dados vêm do servidor. */
export function getDb() {
  ready ??= (async () => {
    const db = await SQLite.openDatabaseAsync('meuplantio.db');
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
    `);
    const v = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'schema');
    if (v?.value === '2') await migrateFrom2(db);
    else if (v?.value === '3') await migrateFrom3(db);
    else if (v?.value !== VERSION) await recreate(db);
    else await db.execAsync(SCHEMA);
    return db;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/**
 * Esquema 2 → 4: as regiões ganham o país (as que já existem são do Brasil) e os lugares de fora do Brasil, e o número
 * passa a ser único dentro do país. O SQLite não troca a restrição de uma tabela: ela é refeita, com os dados e a fila
 * de envio intactos.
 * A próxima sincronização busca tudo de novo: a versão anterior do app, ao receber regiões de outro país com o mesmo
 * número, trocava uma região do Brasil pela de fora (e perdia os núcleos e as plantas dela no celular).
 * Se algo falhar, o banco é recriado vazio (os dados voltam do servidor).
 */
async function migrateFrom2(db: SQLite.SQLiteDatabase) {
  try {
    await db.execAsync(`
      PRAGMA foreign_keys = OFF;
      BEGIN;
      CREATE TABLE regions_v3 (
        id TEXT PRIMARY KEY NOT NULL,
        country TEXT NOT NULL DEFAULT 'Brasil',
        number INTEGER NOT NULL,
        name TEXT NOT NULL,
        ufs TEXT NOT NULL,
        places TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        UNIQUE (country, number)
      );
      INSERT INTO regions_v3 (id, country, number, name, ufs, created_at)
        SELECT id, 'Brasil', number, name, ufs, created_at FROM regions;
      DROP TABLE regions;
      ALTER TABLE regions_v3 RENAME TO regions;
      UPDATE meta SET value = '4' WHERE key = 'schema';
      DELETE FROM meta WHERE key = 'cursor';
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
    await db.execAsync(SCHEMA);
  } catch {
    await db.execAsync('ROLLBACK;').catch(() => undefined);
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await recreate(db);
  }
}

/**
 * Esquema 3 → 4: as regiões de fora do Brasil ganham os países e continentes que abrangem. As que já estão no celular
 * vieram sem eles: a próxima sincronização busca tudo de novo (a fila de envio fica como está).
 */
async function migrateFrom3(db: SQLite.SQLiteDatabase) {
  try {
    await db.execAsync(`
      BEGIN;
      ALTER TABLE regions ADD COLUMN places TEXT NOT NULL DEFAULT '[]';
      UPDATE meta SET value = '4' WHERE key = 'schema';
      DELETE FROM meta WHERE key = 'cursor';
      COMMIT;
    `);
    await db.execAsync(SCHEMA);
  } catch {
    await db.execAsync('ROLLBACK;').catch(() => undefined);
    await recreate(db);
  }
}

async function recreate(db: SQLite.SQLiteDatabase) {
  await db.execAsync(
    [...DATA_TABLES, 'outbox', 'uploads', 'sync_failures'].map((t) => `DROP TABLE IF EXISTS ${t};`).join('\n') + 'DELETE FROM meta;',
  );
  clearPhotos();
  await db.execAsync(SCHEMA);
  await db.runAsync('INSERT INTO meta (key, value) VALUES (?, ?)', 'schema', VERSION);
}

/** Apaga as fotos guardadas no celular (troca de conta ou banco recriado). */
function clearPhotos() {
  try {
    const dir = new Directory(Paths.document, 'photos');
    if (dir.exists) dir.delete();
  } catch {
    /* sem fotos */
  }
}

/**
 * Esquece os dados de outra conta: apaga a cópia local, a fila, as fotos e a posição da sincronização.
 * Usado quando outra pessoa entra neste celular.
 */
export async function resetLocalData() {
  const db = await getDb();
  await db.execAsync(
    [...DATA_TABLES, 'outbox', 'uploads', 'sync_failures'].map((t) => `DELETE FROM ${t};`).join('\n') +
      `DELETE FROM meta WHERE key <> 'schema';`,
  );
  clearPhotos();
}

/** Valor guardado em `meta` (posição da sincronização, dono dos dados…). */
export async function getMeta(key: string) {
  const db = await getDb();
  return (await db.getFirstAsync<{ value: string | null }>('SELECT value FROM meta WHERE key = ?', key))?.value ?? null;
}

export async function setMeta(key: string, value: string | null, conn?: Pick<SQLite.SQLiteDatabase, 'runAsync'>) {
  const c = conn ?? (await getDb());
  await c.runAsync('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}
