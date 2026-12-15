import type { StatusCounts } from '../lib/api';
import { plural } from '../lib/format';
import { StatusBar, StatusLegend } from './charts/StatusBar';
import { CardHeader } from './ui';

/** O cartão "Adubamento" do app: barra segmentada e, embaixo, o percentual de cada status. */
export function AdubamentoCard({ counts, to, note }: { counts: StatusCounts; to?: string; note?: string }) {
  const total = counts.ADUBADA + counts.PROXIMA + counts.NAO_ADUBADA;
  return (
    <section className="card adubamento-card" aria-label="Situação de adubamento">
      <CardHeader title="Adubamento" to={to} />
      <StatusBar counts={counts} />
      <StatusLegend counts={counts} />
      <p className="card-foot">{note ?? `Situação atual de ${plural(total, 'planta ativa', 'plantas ativas')}`}</p>
    </section>
  );
}
