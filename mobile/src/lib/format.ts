/** Datas no formato do Figma: 23.02.2023 (listas) ou 23/02/2023 (formulários). */
export function formatDate(value: string | Date | null | undefined, sep: '.' | '/' = '.') {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return [pad(d.getDate()), pad(d.getMonth() + 1), d.getFullYear()].join(sep);
}

export function formatPercent(n: number) {
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

export function firstName(name: string) {
  return name.split(' ')[0] ?? name;
}
