import { useState, type CSSProperties } from 'react';
import type { StatusCounts } from '../../lib/api';
import { formatPercent, plural } from '../../lib/format';
import { STATUS_ORDER, statusMeta, statusParts } from '../../lib/status';
import { StatusIcon } from '../ui';
import { ChartTooltip } from './ChartCard';

type Part = ReturnType<typeof statusParts>[number];

function describe(parts: Part[]) {
  return parts.map((p) => `${p.label}: ${plural(p.value, 'planta', 'plantas')} (${formatPercent(p.percent)})`).join(', ');
}

/**
 * Barra segmentada fina (como o cartão "Adubamento" do app): cada parte é um bloco
 * com o espaço da superfície entre elas; sem texto, porque a legenda logo abaixo traz os números.
 */
export function StatusBar({
  counts,
  size = 'md',
  interactive = size === 'md',
}: {
  counts: StatusCounts;
  size?: 'sm' | 'md';
  interactive?: boolean;
}) {
  const parts = statusParts(counts);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const [active, setActive] = useState<(Part & { center: number }) | null>(null);

  let cumulative = 0;
  const segments = parts.map((p) => {
    const center = total ? ((cumulative + p.value / 2) / total) * 100 : 0;
    cumulative += p.value;
    return { ...p, center };
  });

  return (
    <div className={`status-bar is-${size}`} role="img" aria-label={total ? describe(parts) : 'Nenhuma planta ativa'}>
      {total === 0 ? <span className="status-bar-empty" /> : null}
      {segments
        .filter((p) => p.value > 0)
        .map((p) => (
          <span
            key={p.key}
            className={`status-bar-segment ${active?.key === p.key ? 'is-active' : ''}`}
            style={{ flexGrow: p.value, background: p.color } as CSSProperties}
            onPointerEnter={interactive ? () => setActive(p) : undefined}
            onPointerLeave={interactive ? () => setActive(null) : undefined}
          />
        ))}
      {interactive && active ? (
        <ChartTooltip
          x={`${active.center}%`}
          y={-6}
          value={`${formatPercent(active.percent)} · ${plural(active.value, 'planta', 'plantas')}`}
          label={active.label}
        />
      ) : null}
    </div>
  );
}

/** Legenda do cartão "Adubamento": ícone + rótulo, percentual grande e a contagem. */
export function StatusLegend({ counts }: { counts: StatusCounts }) {
  const parts = statusParts(counts);
  return (
    <dl className="status-legend">
      {parts.map((p) => (
        <div key={p.key}>
          <dt>
            <StatusIcon status={p.key} size={14} />
            {p.label}
          </dt>
          <dd className="status-legend-value">{formatPercent(p.percent)}</dd>
          <dd className="status-legend-count">{plural(p.value, 'planta', 'plantas')}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Legenda única para várias barras finas (lista de núcleos). */
export function StatusKey() {
  return (
    <ul className="status-key" aria-label="Legenda">
      {STATUS_ORDER.map((s) => (
        <li key={s}>
          <StatusIcon status={s} size={13} />
          {statusMeta[s].plural}
        </li>
      ))}
    </ul>
  );
}
