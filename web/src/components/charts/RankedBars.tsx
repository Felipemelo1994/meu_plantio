import { useState, type CSSProperties } from 'react';
import { formatNumber, formatPercent, percentOf } from '../../lib/format';
import { EmptyState } from '../ui';

export interface RankedItem {
  label: string;
  value: number;
}

/** Junta a cauda em "Outras" para não passar de `limit` linhas. */
export function foldTail(items: RankedItem[], limit: number, otherLabel = 'Outras'): RankedItem[] {
  if (items.length <= limit) return items;
  const head = items.slice(0, limit - 1);
  const rest = items.slice(limit - 1).reduce((sum, i) => sum + i.value, 0);
  return [...head, { label: otherLabel, value: rest }];
}

/**
 * Barras horizontais ordenadas, uma cor só (categorias sem ordem natural).
 * Valor na ponta de cada barra; o tooltip acrescenta a fatia do total.
 */
export function RankedBars({ items, unit, empty }: { items: RankedItem[]; unit: (n: number) => string; empty: string }) {
  const [active, setActive] = useState<number | null>(null);
  if (!items.length) return <EmptyState>{empty}</EmptyState>;
  const max = Math.max(...items.map((i) => i.value));
  const total = items.reduce((s, i) => s + i.value, 0);

  return (
    <ul className="ranked-bars">
      {items.map((item, i) => (
        <li
          key={item.label}
          className={active === i ? 'is-active' : undefined}
          tabIndex={0}
          aria-label={`${item.label}: ${unit(item.value)} (${formatPercent(percentOf(item.value, total))} do total)`}
          onPointerEnter={() => setActive(i)}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(i)}
          onBlur={() => setActive(null)}
        >
          <span className="ranked-label" title={item.label}>
            {item.label}
          </span>
          <span className="ranked-track">
            <span className="ranked-bar" style={{ '--ratio': item.value / max } as CSSProperties} />
            <span className="ranked-value">{formatNumber(item.value)}</span>
            {active === i ? (
              <span className="chart-tooltip ranked-tooltip" role="status">
                <strong>{unit(item.value)}</strong>
                <span>{formatPercent(percentOf(item.value, total))} do total</span>
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
