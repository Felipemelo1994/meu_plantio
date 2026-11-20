import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/** Cargos vistos no Figma: Coordenador Regional e Monitor. */
export const roleEnum = pgEnum('role', ['COORDENADOR_REGIONAL', 'MONITOR']);
export const plantStatusEnum = pgEnum('plant_status', ['ATIVA', 'FINALIZADA']);
export const themeEnum = pgEnum('theme', ['CLARO', 'ESCURO']);

export type Role = (typeof roleEnum.enumValues)[number];

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
};

/** Núcleo (ex.: Jardim do Norte, Flor do Norte, Menino Deus, Novo Airão). */
export const nucleos = pgTable('nucleos', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  /** Período de adubamento (3 a 6 meses) válido para todas as plantas do núcleo. */
  fertilizationPeriodMonths: integer('fertilization_period_months').notNull().default(3),
  ...timestamps,
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: roleEnum('role').notNull().default('MONITOR'),
  avatarUrl: text('avatar_url'),
  theme: themeEnum('theme').notNull().default('CLARO'),
  nucleoId: uuid('nucleo_id').notNull().references(() => nucleos.id),
  ...timestamps,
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
    createdById: uuid('created_by_id').notNull().references(() => users.id),
    ...timestamps,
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
  },
  (t) => [index('fertilizations_plant_date_idx').on(t.plantId, t.date)],
);

export const bugReports = pgTable('bug_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  description: text('description').notNull(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ...timestamps,
});

/* ---------- Relações (para consultas com `with`) ---------- */
export const nucleosRelations = relations(nucleos, ({ many }) => ({ users: many(users), plants: many(plants) }));

export const usersRelations = relations(users, ({ one }) => ({
  nucleo: one(nucleos, { fields: [users.nucleoId], references: [nucleos.id] }),
}));

export const plantsRelations = relations(plants, ({ one, many }) => ({
  nucleo: one(nucleos, { fields: [plants.nucleoId], references: [nucleos.id] }),
  monitor: one(users, { fields: [plants.monitorId], references: [users.id] }),
  fertilizations: many(fertilizations),
}));

export const fertilizationsRelations = relations(fertilizations, ({ one }) => ({
  plant: one(plants, { fields: [fertilizations.plantId], references: [plants.id] }),
}));

export const bugReportsRelations = relations(bugReports, ({ one }) => ({
  user: one(users, { fields: [bugReports.userId], references: [users.id] }),
}));
