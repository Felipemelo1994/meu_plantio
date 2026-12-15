const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const DAY_MS = 24 * 60 * 60 * 1000;

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Datas no formato do app: 09.12.2026. */
export function formatDate(value: string | Date | null | undefined) {
  const d = toDate(value);
  if (!d) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** "7 dez 2026", como no topo da tela da planta. */
export function formatShortDate(value: string | Date | null | undefined) {
  const d = toDate(value);
  if (!d) return '—';
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatTime(value: string | Date) {
  const d = toDate(value);
  return d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
}

/** "2026-12" → "dez" (ou "jan/27" quando vira o ano, para não confundir no eixo). */
export function monthTick(key: string, withYear = false) {
  const [y, m] = key.split('-').map(Number);
  const label = MONTHS_SHORT[m - 1];
  return withYear ? `${label}/${String(y).slice(2)}` : label;
}

/** "2026-12" → "dezembro de 2026". */
export function monthLong(key: string) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_LONG[m - 1]} de ${y}`;
}

export function formatNumber(n: number) {
  return n.toLocaleString('pt-BR');
}

export function formatPercent(n: number) {
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

export function percentOf(part: number, total: number) {
  return total ? Math.round((part / total) * 1000) / 10 : 0;
}

export function plural(n: number, one: string, many: string) {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function daysBetween(from: string | Date, to: Date = new Date()) {
  const d = toDate(from);
  return d ? Math.floor((to.getTime() - d.getTime()) / DAY_MS) : 0;
}

/** Texto do prazo de adubamento ("86 dias para adubar", "Atrasada há 12 dias", "Nunca adubada"). */
export function dueText(
  p: { status: 'ATIVA' | 'FINALIZADA'; finishedAt?: string | null; lastFertilizationAt: string | null; nextFertilizationAt: string | null },
  now: Date = new Date(),
) {
  if (p.status === 'FINALIZADA') return `Finalizada em ${formatDate(p.finishedAt ?? null)}`;
  if (!p.lastFertilizationAt || !p.nextFertilizationAt) return 'Nunca adubada';
  const days = Math.ceil((new Date(p.nextFertilizationAt).getTime() - now.getTime()) / DAY_MS);
  if (days > 0) return `${plural(days, 'dia', 'dias')} para adubar`;
  if (days === 0) return 'Adubar hoje';
  return `Atrasada há ${plural(-days, 'dia', 'dias')}`;
}

/** Duração em dias de um jeito legível: "6 dias", "3 meses", "1 ano e 2 meses". */
export function formatAge(days: number) {
  if (days < 45) return plural(days, 'dia', 'dias');
  const months = Math.round(days / 30.44);
  if (months < 12) return plural(months, 'mês', 'meses');
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest ? `${plural(years, 'ano', 'anos')} e ${plural(rest, 'mês', 'meses')}` : plural(years, 'ano', 'anos');
}
