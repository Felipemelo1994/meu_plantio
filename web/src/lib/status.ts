import { CircleAlert, Clock, type LucideIcon } from 'lucide-react';
import type { FertilizationStatus, StatusCounts } from './api';
import { percentOf } from './format';

/**
 * Status de adubamento, com os mesmos rótulos do app.
 * As cores são fixas (variáveis CSS --status-*) e sempre aparecem com ícone e texto:
 * verde e laranja ficam próximos para quem tem daltonismo, então a cor nunca vem sozinha.
 */
export const STATUS_ORDER: FertilizationStatus[] = ['ADUBADA', 'PROXIMA', 'NAO_ADUBADA'];

export const statusMeta: Record<
  FertilizationStatus,
  { label: string; plural: string; color: string; icon: LucideIcon | 'plant' }
> = {
  ADUBADA: { label: 'Adubada', plural: 'Adubadas', color: 'var(--status-good)', icon: 'plant' },
  PROXIMA: { label: 'Próxima do adubamento', plural: 'Próximas', color: 'var(--status-warning)', icon: Clock },
  NAO_ADUBADA: { label: 'Não adubada', plural: 'Não adubadas', color: 'var(--status-critical)', icon: CircleAlert },
};

export function statusParts(counts: StatusCounts) {
  const total = STATUS_ORDER.reduce((sum, k) => sum + counts[k], 0);
  return STATUS_ORDER.map((key) => ({
    key,
    label: statusMeta[key].plural,
    value: counts[key],
    percent: percentOf(counts[key], total),
    color: statusMeta[key].color,
  }));
}
