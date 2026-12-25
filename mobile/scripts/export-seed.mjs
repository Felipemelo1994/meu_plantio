/**
 * Copia os dados do banco local (Docker) para dentro do app: regiões, núcleos, usuários (com o hash da senha),
 * plantas, adubamentos e as fotos enviadas. Gera src/lib/local/seedData.ts, usado na primeira abertura do app
 * para preencher o banco do celular. O arquivo tem dados pessoais e fica fora do git.
 *
 * Uso (com `docker compose up -d` rodando): npm run seed:export
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DB = process.env.SEED_DB_CONTAINER ?? 'meuplantio-db-1';
const API = process.env.SEED_API_CONTAINER ?? 'meuplantio-api-1';
const OUT = new URL('../src/lib/local/seedData.ts', import.meta.url);

const sql = `select json_build_object(
  'regions', (select coalesce(json_agg(r), '[]') from regions r),
  'nucleos', (select coalesce(json_agg(n), '[]') from nucleos n),
  'plantios', (select coalesce(json_agg(pl), '[]') from plantios pl),
  'users', (select coalesce(json_agg(u), '[]') from users u),
  'plants', (select coalesce(json_agg(p), '[]') from plants p),
  'fertilizations', (select coalesce(json_agg(f), '[]') from fertilizations f)
)`;
const raw = execFileSync('docker', ['exec', DB, 'psql', '-U', 'meuplantio', '-d', 'meuplantio', '-At', '-c', sql], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const data = JSON.parse(raw);

// Datas do Postgres → ISO (o app grava tudo como texto ISO)
const iso = (v) => (v ? new Date(v).toISOString() : null);
const photoName = (url) => (url ? (url.match(/\/uploads\/([^/?#]+)$/)?.[1] ?? null) : null);

const seed = {
  regions: data.regions.map((r) => ({ id: r.id, number: r.number, name: r.name, ufs: r.ufs, createdAt: iso(r.created_at) })),
  nucleos: data.nucleos.map((n) => ({
    id: n.id,
    name: n.name,
    regionId: n.region_id,
    fertilizationPeriodMonths: n.fertilization_period_months,
    area: n.area ?? null,
    createdAt: iso(n.created_at),
  })),
  plantios: data.plantios.map((p) => ({ id: p.id, nucleoId: p.nucleo_id, name: p.name, area: p.area, createdAt: iso(p.created_at) })),
  users: data.users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    passwordHash: u.password_hash,
    role: u.role,
    avatar: photoName(u.avatar_url),
    theme: u.theme,
    nucleoId: u.nucleo_id,
    createdAt: iso(u.created_at),
  })),
  plants: data.plants.map((p) => ({
    id: p.id,
    species: p.species,
    planterName: p.planter_name,
    monitorId: p.monitor_id,
    plantedAt: iso(p.planted_at),
    photo: photoName(p.photo_url),
    address: p.address,
    latitude: p.latitude,
    longitude: p.longitude,
    status: p.status,
    finishedAt: iso(p.finished_at),
    finishReason: p.finish_reason,
    finishDescription: p.finish_description,
    nucleoId: p.nucleo_id,
    plantioId: p.plantio_id,
    createdById: p.created_by_id,
    createdAt: iso(p.created_at),
  })),
  fertilizations: data.fertilizations.map((f) => ({
    id: f.id,
    plantId: f.plant_id,
    type: f.type,
    date: iso(f.date),
    registeredById: f.registered_by_id,
  })),
};

// Fotos citadas pelos dados, em base64 (o app grava cada uma no armazenamento interno)
const wanted = new Set([...seed.users.map((u) => u.avatar), ...seed.plants.map((p) => p.photo)].filter(Boolean));
const dir = mkdtempSync(join(tmpdir(), 'meuplantio-seed-'));
const photos = {};
try {
  execFileSync('docker', ['cp', `${API}:/app/uploads/.`, dir]);
  for (const name of readdirSync(dir)) if (wanted.has(name)) photos[name] = readFileSync(join(dir, name)).toString('base64');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const missing = [...wanted].filter((n) => !photos[n]);

writeFileSync(
  OUT,
  `/* Gerado por scripts/export-seed.mjs em ${new Date().toISOString()}. Não edite: rode \`npm run seed:export\`. */\n` +
    `import type { SeedData } from './seedTypes';\n\n` +
    `export const seedData: SeedData = ${JSON.stringify(seed)};\n\n` +
    `export const seedPhotos: Record<string, string> = ${JSON.stringify(photos)};\n`,
);
console.log(
  `✅ ${seed.regions.length} regiões, ${seed.nucleos.length} núcleos, ${seed.users.length} usuários, ` +
    `${seed.plants.length} plantas, ${seed.fertilizations.length} adubamentos, ${Object.keys(photos).length} fotos` +
    (missing.length ? ` (faltando: ${missing.join(', ')})` : ''),
);
