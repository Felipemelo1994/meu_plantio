import { useId, useState, type ReactNode } from 'react';
import { ChartColumn, Table2 } from 'lucide-react';

/**
 * Cartão de gráfico com a alternância "Tabela": todo valor do gráfico também
 * pode ser lido sem passar o mouse (acessibilidade e leitores de tela).
 */
export function ChartCard({
  title,
  subtitle,
  children,
  table,
  dimmed,
  className = '',
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  table: ReactNode;
  dimmed?: boolean;
  className?: string;
  /** Controles extras no cabeçalho, antes do botão Tabela. */
  actions?: ReactNode;
}) {
  const id = useId();
  const [showTable, setShowTable] = useState(false);
  return (
    <section className={`card chart-card ${className} ${dimmed ? 'is-dimmed' : ''}`} aria-labelledby={id} aria-busy={dimmed}>
      <div className="card-header">
        <div className="card-title">
          <h2 id={id}>{title}</h2>
          {subtitle ? <p className="card-sub">{subtitle}</p> : null}
        </div>
        {actions}
        <button
          type="button"
          className="toggle-view"
          aria-pressed={showTable}
          onClick={() => setShowTable((v) => !v)}
          title={showTable ? 'Ver gráfico' : 'Ver tabela'}
        >
          {showTable ? <ChartColumn size={16} /> : <Table2 size={16} />}
          {showTable ? 'Gráfico' : 'Tabela'}
        </button>
      </div>
      {showTable ? table : children}
    </section>
  );
}

export function DataTable({ columns, rows }: { columns: { label: string; numeric?: boolean }[]; rows: (string | number)[][] }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} scope="col" className={c.numeric ? 'num' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j} className={columns[j]?.numeric ? 'num' : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tooltip dos gráficos: o valor em destaque, o rótulo em segundo plano. */
export function ChartTooltip({ x, y, value, label }: { x: number | string; y: number | string; value: string; label: string }) {
  return (
    <div className="chart-tooltip" style={{ left: x, top: y }} role="status">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
