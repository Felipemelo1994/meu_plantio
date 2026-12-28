import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/** País das regiões brasileiras (as únicas com estados). */
export const BRAZIL = 'Brasil';

/**
 * Cargos: o Coordenador Geral cria regiões e núcleos e vê tudo; o Coordenador Regional cuida dos núcleos da
 * própria região (a do núcleo dele); o Monitor, só do próprio núcleo.
 */
export const roleEnum = pgEnum('role', ['COORDENADOR_GERAL', 'COORDENADOR_REGIONAL', 'MONITOR']);
export const plantStatusEnum = pgEnum('plant_status', ['ATIVA', 'FINALIZADA']);
export const themeEnum = pgEnum('theme', ['CLARO', 'ESCURO']);

export type Role = (typeof roleEnum.enumValues)[number];

/** Contorno de uma área no mapa: pontos [longitude, latitude], sem repetir o primeiro no fim. */
export type Ring = [number, number][];

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
};

/**
 * Sincronização com o app (que funciona sem internet): toda linha gravada ou alterada ganha o próximo número da
 * sequência `sync_seq` (preenchido por trigger, ver drizzle/0004_sync.sql), e o app pede "o que mudou depois do
 * número N". As exclusões ficam em `sync_deletions`.
 */
export const syncSequence = pgSequence('sync_seq');
const syncSeq = {
  syncSeq: bigint('sync_seq', { mode: 'number' }).notNull().default(0),
};

/**
 * Região (ex.: 2ª Região = Amazonas, 1ª Região dos EUA), com os estados (UFs) que abrange, usados no mapa das
 * estatísticas. A numeração recomeça em cada país (ou continente, como a Europa): o número é único dentro dele.
 */
export const regions = pgTable(
  'regions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** País ou continente da região: "Brasil", "EUA", "Europa"… */
    country: text('country').notNull().default(BRAZIL),
    /** Número da região: 2 → "2ª Região". */
    number: integer('number').notNull(),
    name: text('name').notNull(),
    /** Siglas dos estados que a região abrange (uma região pode ter vários: AM, RR…); vazio fora do Brasil. */
    ufs: text('ufs').array().notNull(),
    /**
     * Fora do Brasil, o que a região abrange: países (sigla ISO: US, PT…) e continentes inteiros (europa, oceania…),
     * misturados à vontade ("Europa e Austrália" = europa, AU); vazio no Brasil.
     */
    places: text('places').array().notNull().default(sql`'{}'::text[]`),
    ...timestamps,
    ...syncSeq,
  },
  (t) => [unique('regions_country_number_unique').on(t.country, t.number)],
);

/** Núcleo (ex.: Jardim do Norte, Flor do Norte, Menino Deus, Novo Airão), sempre dentro de uma região. */
export const nucleos = pgTable('nucleos', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  regionId: uuid('region_id')
    .notNull()
    .references(() => regions.id),
  /** Período de adubamento (3 a 6 meses) válido para todas as plantas do núcleo. */
  fertilizationPeriodMonths: integer('fertilization_period_months').notNull().default(3),
  /** Área do núcleo desenhada no mapa (obrigatória nos núcleos novos; os antigos podem não ter). */
  area: jsonb('area').$type<Ring>(),
  ...timestamps,
  ...syncSeq,
});

/**
 * Plantio: uma área de plantio do núcleo. O núcleo pode ter vários, e um plantio pode ficar fora da área do núcleo.
 * Cada planta cai no plantio que contém o local dela.
 */
export const plantios = pgTable(
  'plantios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nucleoId: uuid('nucleo_id')
      .notNull()
      .references(() => nucleos.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    area: jsonb('area').$type<Ring>().notNull(),
    ...timestamps,
    ...syncSeq,
  },
  (t) => [index('plantios_nucleo_idx').on(t.nucleoId)],
);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: roleEnum('role').notNull().default('MONITOR'),
  avatarUrl: text('avatar_url'),
  theme: themeEnum('theme').notNull().default('CLARO'),
  /** Núcleo da pessoa. Só o Coordenador Geral pode ficar sem núcleo (ele vê todos). */
  nucleoId: uuid('nucleo_id').references(() => nucleos.id),
  ...timestamps,
  ...syncSeq,
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const plants = pgTable(
  'plants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    species: text('species').notNull(),
    planterName: text('planter_name').notNull(),
    monitorId: uuid('monitor_id').references(() => users.id, { onDelete: 'set null' }),
    plantedAt: timestamp('planted_at', { withTimezone: true }).notNull(),
    photoUrl: text('photo_url'),
    address: text('address'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    status: plantStatusEnum('status').notNull().default('ATIVA'),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    finishReason: text('finish_reason'),
    finishDescription: text('finish_description'),
    nucleoId: uuid('nucleo_id').notNull().references(() => nucleos.id),
    /** Plantio em que a planta está (calculado pelo local; nulo se ficar fora de todos). */
    plantioId: uuid('plantio_id').references(() => plantios.id, { onDelete: 'set null' }),
    createdById: uuid('created_by_id').notNull().references(() => users.id),
    ...timestamps,
    ...syncSeq,
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [index('plants_nucleo_status_idx').on(t.nucleoId, t.status)],
);

export const fertilizations = pgTable(
  'fertilizations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    plantId: uuid('plant_id').notNull().references(() => plants.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    date: timestamp('date', { withTimezone: true }).notNull().defaultNow(),
    registeredById: uuid('registered_by_id').notNull().references(() => users.id),
    ...timestamps,
    ...syncSeq,
  },
  (t) => [index('fertilizations_plant_date_idx').on(t.plantId, t.date)],
);

export const bugReports = pgTable('bug_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  description: text('description').notNull(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ...timestamps,
});

/** Linhas apagadas (preenchida por trigger), para o app apagar a cópia dele (ids que ele não tem são ignorados). */
export const syncDeletions = pgTable(
  'sync_deletions',
  {
    seq: bigint('seq', { mode: 'number' }).primaryKey(),
    tableName: text('table_name').notNull(),
    rowId: uuid('row_id').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sync_deletions_table_idx').on(t.tableName, t.seq)],
);

/**
 * Respostas já dadas a pedidos com o cabeçalho `Idempotency-Key` (o app reenvia a fila quando a resposta se perde):
 * a mesma chave devolve a mesma resposta, sem repetir a ação.
 */
export const syncRequests = pgTable('sync_requests', {
  key: text('key').notNull(),
  userId: uuid('user_id').notNull(),
  status: integer('status').notNull(),
  body: jsonb('body'),
  ...timestamps,
}, (t) => [primaryKey({ columns: [t.userId, t.key] })]);

/* ---------- Relações (para consultas com `with`) ---------- */
export const regionsRelations = relations(regions, ({ many }) => ({ nucleos: many(nucleos) }));

export const nucleosRelations = relations(nucleos, ({ one, many }) => ({
  region: one(regions, { fields: [nucleos.regionId], references: [regions.id] }),
  users: many(users),
  plants: many(plants),
  plantios: many(plantios),
}));

export const plantiosRelations = relations(plantios, ({ one, many }) => ({
  nucleo: one(nucleos, { fields: [plantios.nucleoId], references: [nucleos.id] }),
  plants: many(plants),
}));

export const usersRelations = relations(users, ({ one }) => ({
  nucleo: one(nucleos, { fields: [users.nucleoId], references: [nucleos.id] }),
}));

export const plantsRelations = relations(plants, ({ one, many }) => ({
  nucleo: one(nucleos, { fields: [plants.nucleoId], references: [nucleos.id] }),
  monitor: one(users, { fields: [plants.monitorId], references: [users.id] }),
  plantio: one(plantios, { fields: [plants.plantioId], references: [plantios.id] }),
  fertilizations: many(fertilizations),
}));

export const fertilizationsRelations = relations(fertilizations, ({ one }) => ({
  plant: one(plants, { fields: [fertilizations.plantId], references: [plants.id] }),
  /** Quem registrou o adubamento (aparece no histórico do dashboard web). */
  registeredBy: one(users, { fields: [fertilizations.registeredById], references: [users.id] }),
}));

export const bugReportsRelations = relations(bugReports, ({ one }) => ({
  user: one(users, { fields: [bugReports.userId], references: [users.id] }),
}));
