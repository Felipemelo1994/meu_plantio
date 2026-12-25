/**
 * Estatísticas do dashboard web. Funções puras (sem banco) para facilitar os testes:
 * as rotas em `routes/stats.ts` só carregam os dados e chamam estas funções.
 */
import { computeStatus, type FertilizationStatus } from './fertilization';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Fuso usado para agrupar por mês quando o cliente não informa `tz`. */
export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

export type StatusCounts = Record<FertilizationStatus, number>;
const emptyCounts = (): StatusCounts => ({ ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 });

export interface FertilizationInput {
  date: Date;
  type: string;
}

export interface PlantInput {
  id: string;
  species: string;
  planterName: string;
  plantedAt: Date;
  photoUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'ATIVA' | 'FINALIZADA';
  finishedAt: Date | null;
  finishReason: string | null;
  monitor: { id: string; name: string } | null;
  /** Plantio em que a planta está (pelo local), quando há. */
  plantio?: { id: string; name: string } | null;
  fertilizations: FertilizationInput[];
}

/** Para a visão geral basta um subconjunto dos campos. */
export interface OverviewPlantInput {
  id: string;
  nucleoId: string;
  species: string;
  latitude: number | null;
  longitude: number | null;
  status: 'ATIVA' | 'FINALIZADA';
  plantedAt: Date;
  fertilizations: { date: Date }[];
}

export interface NucleoInput {
  id: string;
  name: string;
  fertilizationPeriodMonths: number;
}

export interface PeriodOptions {
  /** Quantos meses (incluindo o atual) entram nos gráficos de atividade. */
  months: number;
  timeZone: string;
  now: Date;
}

/* ---------- Datas ---------- */

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const monthFormatters = new Map<string, Intl.DateTimeFormat>();

/** Mês ("AAAA-MM") em que o instante cai, no fuso informado. */
export function monthKey(date: Date, timeZone: string): string {
  let fmt = monthFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit' });
    monthFormatters.set(timeZone, fmt);
  }
  const parts = fmt.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')!.value;
  const month = parts.find((p) => p.type === 'month')!.value;
  return `${year}-${month}`;
}

/** Os últimos `count` meses, do mais antigo ao atual (ex.: ["2026-10", "2026-11", "2026-12"]). */
export function lastMonthKeys(count: number, now: Date, timeZone: string): string[] {
  const [year, month] = monthKey(now, timeZone).split('-').map(Number);
  const current = year * 12 + (month - 1);
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const n = current - i;
    keys.push(`${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`);
  }
  return keys;
}

function latest(dates: { date: Date }[]): Date | null {
  let last: Date | null = null;
  for (const { date } of dates) if (!last || date > last) last = date;
  return last;
}

/* ---------- Agregações ---------- */

/** Mesma normalização do `/dashboard`: "Chacrona " e "chacrona" são a mesma espécie. */
export const normalizeName = (s: string) => s.trim().toLowerCase();

/** Conta ocorrências por chave normalizada; ordena do maior para o menor (empate: alfabética). */
function rank<T>(items: T[], labelOf: (item: T) => string): { label: string; count: number }[] {
  const map = new Map<string, { label: string; count: number }>();
  for (const item of items) {
    const label = labelOf(item).trim();
    const key = normalizeName(label);
    const entry = map.get(key);
    if (entry) entry.count++;
    else map.set(key, { label, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
}

export interface MonthlyActivity {
  month: string;
  fertilizations: number;
  planted: number;
}

/** Adubamentos e novos plantios por mês. Conta também plantas já finalizadas: é histórico. */
export function monthlyActivity(
  plants: { plantedAt: Date; fertilizations: { date: Date }[] }[],
  keys: string[],
  timeZone: string,
): MonthlyActivity[] {
  const buckets = new Map(keys.map((month) => [month, { month, fertilizations: 0, planted: 0 }]));
  for (const p of plants) {
    const planted = buckets.get(monthKey(p.plantedAt, timeZone));
    if (planted) planted.planted++;
    for (const f of p.fertilizations) {
      const bucket = buckets.get(monthKey(f.date, timeZone));
      if (bucket) bucket.fertilizations++;
    }
  }
  return [...buckets.values()];
}

/** Linha da tabela de plantas. Planta finalizada não tem status nem próximo adubamento. */
export function plantRow(p: PlantInput, periodMonths: number, now: Date) {
  const last = latest(p.fertilizations);
  const active = p.status === 'ATIVA';
  const { status, nextDueAt } = computeStatus(last, periodMonths, now);
  return {
    id: p.id,
    species: p.species,
    planterName: p.planterName,
    monitor: p.monitor,
    plantio: p.plantio ?? null,
    plantedAt: p.plantedAt,
    photoUrl: p.photoUrl,
    latitude: p.latitude,
    longitude: p.longitude,
    status: p.status,
    finishedAt: p.finishedAt,
    finishReason: p.finishReason,
    fertilizationsCount: p.fertilizations.length,
    lastFertilizationAt: last,
    nextFertilizationAt: active ? nextDueAt : null,
    fertilizationStatus: active ? status : null,
  };
}

/** Visão geral: uma linha por núcleo, totais e atividade mensal somando todos os núcleos visíveis. */
export function summarizeOverview(nucleos: NucleoInput[], plants: OverviewPlantInput[], opts: PeriodOptions) {
  const { now, timeZone } = opts;
  const keys = lastMonthKeys(opts.months, now, timeZone);
  const since30Days = new Date(now.getTime() - 30 * DAY_MS);

  const byNucleo = new Map<string, OverviewPlantInput[]>();
  for (const p of plants) {
    const list = byNucleo.get(p.nucleoId);
    if (list) list.push(p);
    else byNucleo.set(p.nucleoId, [p]);
  }

  /** Plantas ativas com localização, para o mapa da Home. */
  const points: {
    id: string;
    nucleoId: string;
    species: string;
    latitude: number;
    longitude: number;
    fertilizationStatus: FertilizationStatus;
  }[] = [];

  const rows = nucleos.map((n) => {
    const own = byNucleo.get(n.id) ?? [];
    const active = own.filter((p) => p.status === 'ATIVA');
    const status = emptyCounts();
    for (const p of active) {
      const s = computeStatus(latest(p.fertilizations), n.fertilizationPeriodMonths, now).status;
      status[s]++;
      if (p.latitude != null && p.longitude != null) {
        points.push({ id: p.id, nucleoId: n.id, species: p.species, latitude: p.latitude, longitude: p.longitude, fertilizationStatus: s });
      }
    }
    const allFertilizations = own.flatMap((p) => p.fertilizations);
    return {
      id: n.id,
      name: n.name,
      fertilizationPeriodMonths: n.fertilizationPeriodMonths,
      activePlants: active.length,
      finishedPlants: own.length - active.length,
      speciesCount: new Set(active.map((p) => normalizeName(p.species))).size,
      status,
      fertilizationsLast30Days: allFertilizations.filter((f) => f.date >= since30Days && f.date <= now).length,
      lastFertilizationAt: latest(allFertilizations),
    };
  });

  const status = emptyCounts();
  for (const r of rows) for (const k of Object.keys(status) as FertilizationStatus[]) status[k] += r.status[k];
  const monthly = monthlyActivity(plants, keys, timeZone);
  const visibleNucleos = new Set(nucleos.map((n) => n.id));
  const activePlants = plants.filter((p) => p.status === 'ATIVA' && visibleNucleos.has(p.nucleoId));

  return {
    generatedAt: now,
    period: { months: opts.months, timeZone, from: keys[0], to: keys[keys.length - 1] },
    totals: {
      nucleos: rows.length,
      activePlants: activePlants.length,
      finishedPlants: rows.reduce((sum, r) => sum + r.finishedPlants, 0),
      // União das espécies: a mesma espécie em dois núcleos conta uma vez.
      speciesCount: new Set(activePlants.map((p) => normalizeName(p.species))).size,
      fertilizationsLast30Days: rows.reduce((sum, r) => sum + r.fertilizationsLast30Days, 0),
      fertilizationsInPeriod: monthly.reduce((sum, m) => sum + m.fertilizations, 0),
      plantedInPeriod: monthly.reduce((sum, m) => sum + m.planted, 0),
    },
    status,
    monthly,
    nucleos: rows,
    points,
  };
}

/** Estatísticas de um núcleo (o "plantio"): situação atual, atividade no período e a lista de plantas. */
export function summarizeNucleo(plants: PlantInput[], periodMonths: number, opts: PeriodOptions) {
  const { now, timeZone } = opts;
  const keys = lastMonthKeys(opts.months, now, timeZone);
  const inPeriod = new Set(keys);

  const rows = plants.map((p) => plantRow(p, periodMonths, now));
  const status = emptyCounts();
  for (const r of rows) if (r.fertilizationStatus) status[r.fertilizationStatus]++;

  const active = plants.filter((p) => p.status === 'ATIVA');
  const periodFertilizations = plants.flatMap((p) => p.fertilizations).filter((f) => inPeriod.has(monthKey(f.date, timeZone)));
  const monthly = monthlyActivity(plants, keys, timeZone);

  return {
    generatedAt: now,
    period: { months: opts.months, timeZone, from: keys[0], to: keys[keys.length - 1] },
    totals: {
      activePlants: active.length,
      finishedPlants: plants.length - active.length,
      speciesCount: new Set(active.map((p) => normalizeName(p.species))).size,
      fertilizationsInPeriod: periodFertilizations.length,
      plantedInPeriod: monthly.reduce((sum, m) => sum + m.planted, 0),
    },
    status,
    monthly,
    species: rank(active, (p) => p.species).map(({ label, count }) => ({ name: label, count })),
    fertilizerTypes: rank(periodFertilizations, (f) => f.type).map(({ label, count }) => ({ type: label, count })),
    finishReasons: rank(
      plants.filter((p) => p.status === 'FINALIZADA' && p.finishReason),
      (p) => p.finishReason!,
    ).map(({ label, count }) => ({ reason: label, count })),
    plants: rows,
  };
}

/** Números da tela de uma planta. */
export function plantDetailStats(
  p: { plantedAt: Date; status: 'ATIVA' | 'FINALIZADA'; fertilizations: { date: Date }[] },
  periodMonths: number,
  now: Date,
) {
  const dates = p.fertilizations.map((f) => f.date).sort((a, b) => a.getTime() - b.getTime());
  const last = dates[dates.length - 1] ?? null;
  const { nextDueAt } = computeStatus(last, periodMonths, now);
  const intervals = dates.slice(1).map((d, i) => (d.getTime() - dates[i].getTime()) / DAY_MS);
  return {
    fertilizationsCount: dates.length,
    ageDays: Math.max(0, Math.floor((now.getTime() - p.plantedAt.getTime()) / DAY_MS)),
    daysSinceLastFertilization: last ? Math.floor((now.getTime() - last.getTime()) / DAY_MS) : null,
    /** Negativo quando o adubamento está atrasado. */
    daysUntilNextFertilization:
      p.status === 'ATIVA' && nextDueAt ? Math.ceil((nextDueAt.getTime() - now.getTime()) / DAY_MS) : null,
    averageIntervalDays: intervals.length ? Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length) : null,
  };
}
