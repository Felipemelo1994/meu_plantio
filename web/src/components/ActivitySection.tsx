import type { ReactNode } from 'react';
import type { MonthlyActivity } from '../lib/api';
import { formatNumber, monthLong, monthTick, plural } from '../lib/format';
import { PERIOD_OPTIONS } from '../lib/usePeriod';
import { ChartCard, DataTable } from './charts/ChartCard';
import { ColumnChart } from './charts/ColumnChart';
import { Pills } from './ui';

/**
 * Seção "Atividade": o filtro de período fica numa linha acima dos gráficos
 * que ele controla, e todos eles mudam juntos.
 */
export function ActivitySection({
  months,
  onMonthsChange,
  children,
}: {
  months: number;
  onMonthsChange: (m: number) => void;
  children: ReactNode;
}) {
  return (
    <section className="section" aria-labelledby="atividade">
      <div className="section-header">
        <h2 id="atividade">Atividade</h2>
        <Pills label="Período" options={PERIOD_OPTIONS} value={months} onChange={onMonthsChange} />
      </div>
      <div className="grid-auto">{children}</div>
    </section>
  );
}

/** Colunas por mês (adubações ou novos plantios) com a tabela equivalente. */
export function MonthlyChartCard({
  title,
  monthly,
  field,
  one,
  many,
  months,
  dimmed,
}: {
  title: string;
  monthly: MonthlyActivity[];
  field: 'fertilizations' | 'planted';
  one: string;
  many: string;
  months: number;
  dimmed?: boolean;
}) {
  const data = monthly.map((m, i) => ({
    key: m.month,
    tick: monthTick(m.month, i === 0 || m.month.endsWith('-01')),
    label: monthLong(m.month),
    value: m[field],
  }));
  const total = data.reduce((s, d) => s + d.value, 0);
  const unit = (n: number) => plural(n, one, many);
  return (
    <ChartCard
      title={title}
      subtitle={`${unit(total)} nos últimos ${months} meses`}
      dimmed={dimmed}
      table={
        <DataTable
          columns={[{ label: 'Mês' }, { label: many[0].toUpperCase() + many.slice(1), numeric: true }]}
          rows={data.map((d) => [d.label, formatNumber(d.value)])}
        />
      }
    >
      <ColumnChart data={data} unit={unit} />
    </ChartCard>
  );
}
