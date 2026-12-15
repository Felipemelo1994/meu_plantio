import { useState } from 'react';
import { useElementWidth } from '../../lib/useQuery';
import { formatNumber } from '../../lib/format';
import { ChartTooltip } from './ChartCard';

export interface ColumnDatum {
  key: string;
  /** Rótulo curto do eixo (ex.: "dez"). */
  tick: string;
  /** Rótulo completo para tooltip e leitores de tela (ex.: "dezembro de 2026"). */
  label: string;
  value: number;
}

const HEIGHT = 230;
const MARGIN = { top: 26, right: 8, bottom: 30, left: 34 };
const MAX_BAR = 24;

/** Escala "redonda" para o eixo Y: 0, 2, 4, 6… */
function niceScale(max: number): { top: number; ticks: number[] } {
  if (max <= 0) return { top: 4, ticks: [0, 1, 2, 3, 4] };
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const stepInt = Math.max(1, Math.round(step));
  const top = Math.ceil(max / stepInt) * stepInt;
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += stepInt) ticks.push(t);
  return { top, ticks };
}

/** Coluna com o topo arredondado (4px) e a base reta, apoiada na linha de base. */
function columnPath(x: number, y: number, w: number, base: number) {
  const h = base - y;
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

/**
 * Colunas de uma série só (sem legenda: o título do cartão diz o que é).
 * Rótulo de valor só na última coluna e na maior; o resto fica no eixo, no tooltip e na tabela.
 */
export function ColumnChart({ data, unit }: { data: ColumnDatum[]; unit: (n: number) => string }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const max = Math.max(0, ...data.map((d) => d.value));
  const { top, ticks } = niceScale(max);
  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const base = MARGIN.top + plotH;
  const band = data.length ? plotW / data.length : 0;
  const barW = Math.max(4, Math.min(MAX_BAR, band * 0.56));
  const y = (v: number) => base - (v / top) * plotH;
  const xCenter = (i: number) => MARGIN.left + i * band + band / 2;

  const maxIndex = data.findIndex((d) => d.value === max);
  const lastIndex = data.length - 1;
  const labelled = new Set([lastIndex, maxIndex].filter((i) => i >= 0 && data[i].value > 0));
  const tickEvery = band >= 38 ? 1 : band >= 20 ? 2 : 3;
  const empty = max === 0;

  return (
    <div className="column-chart" ref={ref} onPointerLeave={() => setActive(null)}>
      {width > 0 ? (
        <svg width={width} height={HEIGHT} role="img" aria-label={data.map((d) => `${d.label}: ${unit(d.value)}`).join('; ')}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis-text" x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {formatNumber(t)}
              </text>
            </g>
          ))}
          <line className="chart-baseline" x1={MARGIN.left} x2={width - MARGIN.right} y1={base} y2={base} />

          {data.map((d, i) => {
            const x = xCenter(i) - barW / 2;
            const showTick = (lastIndex - i) % tickEvery === 0;
            return (
              <g key={d.key}>
                {d.value > 0 ? (
                  <path className={`chart-column ${active === i ? 'is-active' : ''}`} d={columnPath(x, y(d.value), barW, base)} />
                ) : null}
                {labelled.has(i) ? (
                  <text className="chart-value-text" x={xCenter(i)} y={y(d.value) - 8} textAnchor="middle">
                    {formatNumber(d.value)}
                  </text>
                ) : null}
                {showTick ? (
                  <text className="chart-axis-text" x={xCenter(i)} y={base + 20} textAnchor="middle">
                    {d.tick}
                  </text>
                ) : null}
                {/* Área de hover/foco: a faixa inteira do mês, maior que a coluna. */}
                <rect
                  className="chart-hit"
                  x={MARGIN.left + i * band}
                  y={MARGIN.top - 10}
                  width={band}
                  height={plotH + 10}
                  tabIndex={0}
                  role="img"
                  aria-label={`${d.label}: ${unit(d.value)}`}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                />
              </g>
            );
          })}
        </svg>
      ) : (
        <div style={{ height: HEIGHT }} />
      )}
      {empty && width > 0 ? <p className="chart-empty">Nenhum registro no período</p> : null}
      {active !== null && data[active] ? (
        <ChartTooltip
          x={xCenter(active)}
          y={Math.min(y(data[active].value), base) - 12}
          value={unit(data[active].value)}
          label={data[active].label}
        />
      ) : null}
    </div>
  );
}
