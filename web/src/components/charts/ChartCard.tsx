import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChartBar, Table } from '../../lib/icons';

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
          {showTable ? <ChartBar size={16} /> : <Table size={16} />}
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
  const ref = useRef<HTMLDivElement>(null);
  // Centralizado no ponto, mas sem passar das bordas do gráfico: perto de uma ponta, ele desliza para dentro
  // (senão o painel cortava a metade que sobrava).
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const tip = el.getBoundingClientRect();
    const area = box.getBoundingClientRect();
    const left = tip.left - shift;
    const right = tip.right - shift;
    let next = 0;
    if (left < area.left) next = area.left - left;
    else if (right > area.right) next = Math.max(area.right - right, area.left - left);
    if (Math.abs(next - shift) > 0.5) setShift(next);
  }, [x, y, value, label, shift]);
  return (
    <div
      ref={ref}
      className="chart-tooltip"
      style={{ left: x, top: y, transform: `translate(calc(-50% + ${shift}px), -100%)` }}
      role="status"
    >
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
