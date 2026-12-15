import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

export const PERIOD_OPTIONS = [
  { value: 3, label: '3 meses' },
  { value: 6, label: '6 meses' },
  { value: 12, label: '12 meses' },
];
const DEFAULT_MONTHS = 6;

/** Período dos gráficos de atividade, guardado na URL (?meses=6) para poder compartilhar o link. */
export function usePeriod() {
  const [params, setParams] = useSearchParams();
  const raw = Number(params.get('meses'));
  const months = PERIOD_OPTIONS.some((o) => o.value === raw) ? raw : DEFAULT_MONTHS;
  const setMonths = useCallback(
    (m: number) =>
      setParams(
        (p) => {
          p.set('meses', String(m));
          return p;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [months, setMonths] as const;
}
