import { useState } from 'react';
import { useElementWidth } from '../../lib/useQuery';
import { formatDate } from '../../lib/format';
import { ChartTooltip } from './ChartCard';

interface TimelineProps {
  plantedAt: string;
  finishedAt: string | null;
  nextFertilizationAt: string | null;
  periodMonths: number;
  history: { id: string; type: string; date: string }[];
}

const HEIGHT = 128;
const AXIS_Y = 64;
const PAD_X = 16;

function addMonths(date: Date, months: number) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

/**
 * Linha do tempo da planta: plantio → adubações → hoje → próximo adubamento.
 * A faixa clara depois de cada adubação mostra o período em que ela vale;
 * os buracos entre as faixas são os períodos em que a planta ficou sem adubo em dia.
 */
export function Timeline({ plantedAt, finishedAt, nextFertilizationAt, periodMonths, history }: TimelineProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<string | null>(null);

  const now = new Date();
  const start = new Date(plantedAt);
  const next = nextFertilizationAt ? new Date(nextFertilizationAt) : null;
  const end = finishedAt ? new Date(finishedAt) : new Date(Math.max(now.getTime(), next?.getTime() ?? 0));
  const span = Math.max(end.getTime() - start.getTime(), 24 * 60 * 60 * 1000);
  const domainStart = start.getTime() - span * 0.02;
  const domainEnd = end.getTime() + span * 0.02;
  const plotW = Math.max(0, width - PAD_X * 2);
  const x = (d: Date) => PAD_X + ((d.getTime() - domainStart) / (domainEnd - domainStart)) * plotW;
  const clampX = (d: Date) => Math.min(Math.max(x(d), PAD_X), PAD_X + plotW);

  const events = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const showToday = !finishedAt;
  const activeEvent = events.find((e) => e.id === active);

  return (
    <div className="timeline" ref={ref} onPointerLeave={() => setActive(null)}>
      {width > 0 ? (
        <svg width={width} height={HEIGHT} role="img" aria-label={`Plantada em ${formatDate(plantedAt)}; ${events.length} adubações`}>
          <line className="chart-baseline" x1={PAD_X} x2={PAD_X + plotW} y1={AXIS_Y} y2={AXIS_Y} />

          {/* Período coberto por cada adubação */}
          {events.map((e) => {
            const from = new Date(e.date);
            const to = addMonths(from, periodMonths);
            return (
              <rect
                key={`cover-${e.id}`}
                className="timeline-cover"
                x={clampX(from)}
                y={AXIS_Y - 4}
                width={Math.max(0, clampX(to) - clampX(from))}
                height={8}
                rx={4}
              />
            );
          })}

          {showToday ? (
            <g>
              <line className="chart-reference" x1={x(now)} x2={x(now)} y1={18} y2={AXIS_Y + 22} />
              <text className="chart-axis-text" x={x(now)} y={12} textAnchor="middle">
                Hoje
              </text>
            </g>
          ) : null}

          {/* Plantio */}
          <circle className="timeline-plant" cx={x(start)} cy={AXIS_Y} r={6} />
          <text className="chart-axis-text" x={x(start)} y={AXIS_Y + 38} textAnchor="start">
            Plantio · {formatDate(plantedAt)}
          </text>

          {/* Próximo adubamento (ou finalização) */}
          {next && !finishedAt ? (
            <g>
              <circle className="timeline-next" cx={x(next)} cy={AXIS_Y} r={6} />
              <text className="chart-axis-text" x={x(next)} y={AXIS_Y + 56} textAnchor="end">
                Próximo · {formatDate(next)}
              </text>
            </g>
          ) : null}
          {finishedAt ? (
            <g>
              <circle className="timeline-next is-finished" cx={x(end)} cy={AXIS_Y} r={6} />
              <text className="chart-axis-text" x={x(end)} y={AXIS_Y + 56} textAnchor="end">
                Finalizada · {formatDate(finishedAt)}
              </text>
            </g>
          ) : null}

          {/* Adubações: ponto com anel da cor da superfície e área de toque de 28px */}
          {events.map((e) => (
            <g key={e.id}>
              <circle className={`timeline-dot ${active === e.id ? 'is-active' : ''}`} cx={x(new Date(e.date))} cy={AXIS_Y} r={6} />
              <circle
                className="chart-hit"
                cx={x(new Date(e.date))}
                cy={AXIS_Y}
                r={14}
                tabIndex={0}
                role="img"
                aria-label={`${e.type}, ${formatDate(e.date)}`}
                onPointerEnter={() => setActive(e.id)}
                onFocus={() => setActive(e.id)}
                onBlur={() => setActive(null)}
              />
            </g>
          ))}
        </svg>
      ) : (
        <div style={{ height: HEIGHT }} />
      )}
      {activeEvent ? (
        <ChartTooltip x={x(new Date(activeEvent.date))} y={AXIS_Y - 16} value={activeEvent.type} label={formatDate(activeEvent.date)} />
      ) : null}
    </div>
  );
}
