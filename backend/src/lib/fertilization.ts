/**
 * Status de adubamento (Figma): a planta está "adubada", "próxima do adubamento"
 * ou "não adubada", conforme o período (3–6 meses) definido para o núcleo.
 */
export type FertilizationStatus = 'ADUBADA' | 'PROXIMA' | 'NAO_ADUBADA';

/** Janela, em dias, antes do vencimento em que a planta passa a "próxima do adubamento". */
export const NEAR_WINDOW_DAYS = 15;

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

export function computeStatus(
  lastFertilization: Date | null | undefined,
  periodMonths: number,
  now: Date = new Date(),
): { status: FertilizationStatus; nextDueAt: Date | null } {
  if (!lastFertilization) return { status: 'NAO_ADUBADA', nextDueAt: null };
  const nextDueAt = addMonths(lastFertilization, periodMonths);
  const msLeft = nextDueAt.getTime() - now.getTime();
  if (msLeft <= 0) return { status: 'NAO_ADUBADA', nextDueAt };
  if (msLeft <= NEAR_WINDOW_DAYS * 24 * 60 * 60 * 1000) return { status: 'PROXIMA', nextDueAt };
  return { status: 'ADUBADA', nextDueAt };
}
