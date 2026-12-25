import * as SQLite from 'expo-sqlite';
import { Directory, File, Paths } from 'expo-file-system';
import { seedData, seedPhotos } from './seedData';

/**
 * Banco do app no armazenamento interno do celular (SQLite). Guarda tudo o que antes ficava no servidor:
 * regiões, núcleos, usuários, plantas, adubamentos e bugs reportados. Na primeira abertura é preenchido com os
 * dados copiados do computador (`seedData`).
 */
const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
CREATE TABLE IF NOT EXISTS regions (
  id TEXT PRIMARY KEY NOT NULL,
  number INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  ufs TEXT NOT NULL,
  created_at TEXT NOT NULL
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
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'MONITOR',
  avatar_url TEXT,
  theme TEXT NOT NULL DEFAULT 'ESCURO',
  nucleo_id TEXT NOT NULL REFERENCES nucleos(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plants (
  id TEXT PRIMARY KEY NOT NULL,
  species TEXT NOT NULL,
  planter_name TEXT NOT NULL,
  monitor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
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
  created_by_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plants_nucleo_status_idx ON plants (nucleo_id, status);
CREATE TABLE IF NOT EXISTS fertilizations (
  id TEXT PRIMARY KEY NOT NULL,
  plant_id TEXT NOT NULL REFERENCES plants(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  registered_by_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS fertilizations_plant_date_idx ON fertilizations (plant_id, date);
CREATE TABLE IF NOT EXISTS bug_reports (
  id TEXT PRIMARY KEY NOT NULL,
  description TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
`;

/** Pasta das fotos (plantas e perfis) no armazenamento interno do app. */
export function photosDir() {
  const dir = new Directory(Paths.document, 'photos');
  dir.create({ idempotent: true, intermediates: true });
  return dir;
}

let ready: Promise<SQLite.SQLiteDatabase> | null = null;

/** Abre o banco (uma vez), cria as tabelas e, na primeira abertura, copia os dados iniciais. */
export function getDb() {
  ready ??= (async () => {
    const db = await SQLite.openDatabaseAsync('meuplantio.db');
    await db.execAsync(SCHEMA);
    await upgrade(db);
    const seeded = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'seeded');
    if (!seeded) await importSeed(db);
    return db;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/**
 * Bancos criados por versões anteriores do app: acrescenta as colunas novas (área do núcleo e plantio da planta).
 * A tabela de plantios já vem do `CREATE TABLE IF NOT EXISTS`.
 */
async function upgrade(db: SQLite.SQLiteDatabase) {
  const has = async (table: string, column: string) =>
    (await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`)).some((c) => c.name === column);
  if (!(await has('nucleos', 'area'))) await db.execAsync('ALTER TABLE nucleos ADD COLUMN area TEXT');
  if (!(await has('plants', 'plantio_id')))
    await db.execAsync('ALTER TABLE plants ADD COLUMN plantio_id TEXT REFERENCES plantios(id) ON DELETE SET NULL');
}

/** Grava as fotos iniciais como arquivos e devolve nome → endereço local (file://). */
function writeSeedPhotos() {
  const dir = photosDir();
  const urls: Record<string, string> = {};
  for (const [name, base64] of Object.entries(seedPhotos)) {
    const file = new File(dir, name);
    if (!file.exists) {
      file.create({ intermediates: true });
      file.writeSync(base64, { encoding: 'base64' });
    }
    urls[name] = file.uri;
  }
  return urls;
}

async function importSeed(db: SQLite.SQLiteDatabase) {
  const photo = writeSeedPhotos();
  const now = new Date().toISOString();
  const url = (name: string | null) => (name ? (photo[name] ?? null) : null);
  await db.withExclusiveTransactionAsync(async (tx) => {
    for (const r of seedData.regions) {
      await tx.runAsync(
        'INSERT INTO regions (id, number, name, ufs, created_at) VALUES (?, ?, ?, ?, ?)',
        r.id,
        r.number,
        r.name,
        JSON.stringify(r.ufs),
        r.createdAt ?? now,
      );
    }
    for (const n of seedData.nucleos) {
      await tx.runAsync(
        'INSERT INTO nucleos (id, name, region_id, fertilization_period_months, area, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        n.id,
        n.name,
        n.regionId,
        n.fertilizationPeriodMonths,
        n.area ? JSON.stringify(n.area) : null,
        n.createdAt ?? now,
      );
    }
    for (const p of seedData.plantios ?? []) {
      await tx.runAsync(
        'INSERT INTO plantios (id, nucleo_id, name, area, created_at) VALUES (?, ?, ?, ?, ?)',
        p.id,
        p.nucleoId,
        p.name,
        JSON.stringify(p.area),
        p.createdAt ?? now,
      );
    }
    for (const u of seedData.users) {
      await tx.runAsync(
        `INSERT INTO users (id, name, email, password_hash, role, avatar_url, theme, nucleo_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        u.id,
        u.name,
        u.email,
        u.passwordHash,
        u.role,
        url(u.avatar),
        u.theme,
        u.nucleoId,
        u.createdAt ?? now,
        now,
      );
    }
    for (const p of seedData.plants) {
      await tx.runAsync(
        `INSERT INTO plants (id, species, planter_name, monitor_id, planted_at, photo_url, address, latitude, longitude, status,
           finished_at, finish_reason, finish_description, nucleo_id, plantio_id, created_by_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        p.id,
        p.species,
        p.planterName,
        p.monitorId,
        p.plantedAt ?? now,
        url(p.photo),
        p.address,
        p.latitude,
        p.longitude,
        p.status,
        p.finishedAt,
        p.finishReason,
        p.finishDescription,
        p.nucleoId,
        p.plantioId ?? null,
        p.createdById,
        p.createdAt ?? now,
        now,
      );
    }
    for (const f of seedData.fertilizations) {
      await tx.runAsync(
        'INSERT INTO fertilizations (id, plant_id, type, date, registered_by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        f.id,
        f.plantId,
        f.type,
        f.date ?? now,
        f.registeredById,
        now,
      );
    }
    await tx.runAsync('INSERT INTO meta (key, value) VALUES (?, ?)', 'seeded', now);
  });
}
