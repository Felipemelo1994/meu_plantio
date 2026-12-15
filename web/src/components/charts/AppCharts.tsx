import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import type { FertilizationStatus, MonthlyActivity, StatusCounts } from '../../lib/api';
import { formatNumber, formatPercent, monthLong, monthTick, percentOf, plural } from '../../lib/format';
import { statusMeta } from '../../lib/status';
import { EmptyState, StatusIcon } from '../ui';
import { ChartCard, DataTable } from './ChartCard';
import { StatusBar } from './StatusBar';

/*
 * Os gráficos das estatísticas do app, para o navegador: os três medidores redondos (tracinhos, onda e arco),
 * a situação das plantas (barra + blocos por status), as colunas por mês (plantios e adubações lado a lado),
 * rankings com barrinha e os blocos de cobertura do cadastro.
 */

export const GAUGE = 104;
const clamp = (n: number) => (Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0);

/** Vira true logo depois de montar: as transições de CSS partem do zero, como as animações do app. */
function useMounted() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return on;
}

function GaugeValue({ value, unit }: { value: string; unit?: string }) {
  return (
    <span className="gauge-value">
      {value}
      {unit ? <small>{unit}</small> : null}
    </span>
  );
}

const TICKS = 44;

/** Mostrador de tracinhos: os acesos (do alto, no sentido horário) mostram `fraction`. */
export function TickDial({ value, unit, fraction }: { value: string; unit?: string; fraction: number }) {
  const lit = Math.round(clamp(fraction) * TICKS);
  const c = GAUGE / 2;
  return (
    <div className="gauge">
      <svg className="tick-dial" width={GAUGE} height={GAUGE} aria-hidden="true">
        {Array.from({ length: TICKS }, (_, i) => {
          const a = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
          const on = i < lit;
          return (
            <line
              key={i}
              x1={c + Math.cos(a) * (c - 2)}
              y1={c + Math.sin(a) * (c - 2)}
              x2={c + Math.cos(a) * (c - (on ? 13 : 10))}
              y2={c + Math.sin(a) * (c - (on ? 13 : 10))}
              stroke={on ? 'var(--gauge-tick-on)' : 'var(--gauge-track)'}
              strokeOpacity={on ? 0.45 + 0.55 * (i / Math.max(lit, 1)) : 1}
              strokeWidth={2.4}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <GaugeValue value={value} unit={unit} />
    </div>
  );
}

/** Círculo que enche com uma onda laranja em movimento: o nível mostra `fraction`. */
export function WaveGauge({ value, unit, fraction }: { value: string; unit?: string; fraction: number }) {
  const mounted = useMounted();
  const id = 'wave' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const w = GAUGE;
  const level = mounted ? clamp(fraction) : 0;
  // Com nível zero a crista (8px) fica abaixo do círculo, sem aparecer
  const y = (GAUGE + 10) * (1 - level) - 8;
  const wave = `M0 8 Q ${w / 4} 0 ${w / 2} 8 T ${w} 8 T ${(w * 3) / 2} 8 T ${w * 2} 8 V ${w + 16} H 0 Z`;
  return (
    <div className="gauge">
      <div className="wave-circle" aria-hidden="true">
        <div className="wave-level" style={{ transform: `translateY(${y}px)` }}>
          <svg className="wave-drift" width={w * 2} height={w + 16}>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#F2B347" />
                <stop offset="0.45" stopColor="#B8661F" />
                <stop offset="1" stopColor="#3A2410" />
              </linearGradient>
            </defs>
            <path d={wave} fill={`url(#${id})`} />
          </svg>
        </div>
      </div>
      <GaugeValue value={value} unit={unit} />
    </div>
  );
}

const ARC_DEG = 300;

/** Arco aberto embaixo (como um velocímetro), preenchido até `fraction` com um degradê verde. */
export function ArcGauge({ value, unit, fraction }: { value: string; unit?: string; fraction: number }) {
  const mounted = useMounted();
  const id = 'arc' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const stroke = 8;
  const r = GAUGE / 2 - stroke / 2 - 2;
  const circ = 2 * Math.PI * r;
  const arc = (circ * ARC_DEG) / 360;
  const rotation = 90 + (360 - ARC_DEG) / 2;
  const ring = {
    cx: GAUGE / 2,
    cy: GAUGE / 2,
    r,
    strokeWidth: stroke,
    strokeLinecap: 'round' as const,
    fill: 'none',
    strokeDasharray: `${arc} ${circ}`,
    transform: `rotate(${rotation} ${GAUGE / 2} ${GAUGE / 2})`,
  };
  return (
    <div className="gauge">
      <svg width={GAUGE} height={GAUGE} className="gauge-svg" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#026B35" />
            <stop offset="0.6" stopColor="#23A763" />
            <stop offset="1" stopColor="#4BE38F" />
          </linearGradient>
        </defs>
        <circle {...ring} stroke="var(--gauge-track)" />
        <circle {...ring} className="arc-fill" stroke={`url(#${id})`} strokeDashoffset={arc * (1 - (mounted ? clamp(fraction) : 0))} />
      </svg>
      <GaugeValue value={value} unit={unit} />
    </div>
  );
}

/** Medidor com o rótulo embaixo (ícone + texto), como no app. */
export function GaugeItem({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <figure className="gauge-item">
      {children}
      <figcaption>
        {icon}
        {label}
      </figcaption>
    </figure>
  );
}

/** Os três medidores lado a lado e uma nota embaixo. */
export function GaugesCard({
  title,
  children,
  note,
  className = '',
}: {
  title: string;
  children: ReactNode;
  note?: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section className={`card gauges-card ${className}`} aria-labelledby={id}>
      <div className="card-header">
        <h2 id={id}>{title}</h2>
      </div>
      <div className="gauges-row">{children}</div>
      {note ? <p className="gauges-note">{note}</p> : null}
    </section>
  );
}

const STATUS_KEYS: FertilizationStatus[] = ['ADUBADA', 'PROXIMA', 'NAO_ADUBADA'];

/** "Situação das plantas": a barra com a parte de cada status e um bloco por status (contagem e %). */
export function StatusSummaryCard({ counts, note }: { counts: StatusCounts; note?: string }) {
  const id = useId();
  const total = counts.ADUBADA + counts.PROXIMA + counts.NAO_ADUBADA;
  return (
    <section className="card" aria-labelledby={id}>
      <div className="card-header">
        <h2 id={id}>Situação das plantas</h2>
      </div>
      <StatusBar counts={counts} />
      <div className="status-tiles">
        {STATUS_KEYS.map((k) => (
          <div key={k} className="status-tile">
            <span className="status-tile-label">
              <StatusIcon status={k} size={14} />
              {statusMeta[k].plural}
            </span>
            <strong>{formatNumber(counts[k])}</strong>
            <small>{formatPercent(percentOf(counts[k], total))}</small>
          </div>
        ))}
      </div>
      <p className="card-foot">{note ?? `Situação atual de ${plural(total, 'planta ativa', 'plantas ativas')}`}</p>
    </section>
  );
}

const PLANTED = 'var(--series-planted)';
const FERTILIZED = 'var(--series-fertilized)';

/**
 * Colunas por mês como no app: plantios (verde) e adubações (laranja) lado a lado, com 2px de folga.
 * Passar o mouse ou clicar num mês mostra os números dele embaixo; começa no mês atual.
 */
export function MonthPairsCard({ monthly, months, dimmed }: { monthly: MonthlyActivity[]; months: number; dimmed?: boolean }) {
  const mounted = useMounted();
  const [sel, setSel] = useState(monthly.length - 1);
  const cur = monthly[Math.min(sel, monthly.length - 1)];
  const max = Math.max(1, ...monthly.map((m) => Math.max(m.planted, m.fertilizations)));
  const planted = monthly.reduce((s, m) => s + m.planted, 0);
  const ferts = monthly.reduce((s, m) => s + m.fertilizations, 0);
  // Com muitos meses, só alguns rótulos embaixo (o mês escolhido sempre aparece)
  const every = monthly.length > 12 ? 3 : 1;

  return (
    <ChartCard
      title={`Últimos ${months} meses`}
      subtitle={`${plural(planted, 'plantio', 'plantios')} · ${plural(ferts, 'adubação', 'adubações')}`}
      dimmed={dimmed}
      table={
        <DataTable
          columns={[{ label: 'Mês' }, { label: 'Plantios', numeric: true }, { label: 'Adubações', numeric: true }]}
          rows={monthly.map((m) => [monthLong(m.month), formatNumber(m.planted), formatNumber(m.fertilizations)])}
        />
      }
    >
      <div className="pairs-chart">
        <div className="pairs-legend">
          <span>
            <i style={{ background: PLANTED }} />
            Plantios
          </span>
          <span>
            <i style={{ background: FERTILIZED }} />
            Adubações
          </span>
        </div>
        <div className="pairs-columns" style={{ '--count': monthly.length } as CSSProperties}>
          {monthly.map((m, i) => {
            const active = cur?.month === m.month;
            const showTick = active || i === monthly.length - 1 || (monthly.length - 1 - i) % every === 0;
            return (
              <button
                type="button"
                key={m.month}
                className={`pairs-month${active ? ' is-active' : ''}`}
                onClick={() => setSel(i)}
                onPointerEnter={() => setSel(i)}
                onFocus={() => setSel(i)}
                aria-pressed={active}
                aria-label={`${monthLong(m.month)}: ${plural(m.planted, 'plantio', 'plantios')}, ${plural(m.fertilizations, 'adubação', 'adubações')}`}
              >
                <span className="pairs-bars">
                  <Bar value={m.planted} max={max} color={PLANTED} on={mounted} delay={i * 40} />
                  <Bar value={m.fertilizations} max={max} color={FERTILIZED} on={mounted} delay={i * 40 + 20} />
                </span>
                <span className="pairs-tick">{showTick ? monthTick(m.month, m.month.endsWith('-01')) : ''}</span>
              </button>
            );
          })}
        </div>
        {cur ? (
          <p className="pairs-caption" role="status">
            <strong>{monthLong(cur.month)}</strong>
            {'  '}
            {plural(cur.planted, 'plantio', 'plantios')} · {plural(cur.fertilizations, 'adubação', 'adubações')}
          </p>
        ) : null}
      </div>
    </ChartCard>
  );
}

/** Coluna que cresce da base até o valor; vazia, fica só um traço. */
function Bar({ value, max, color, on, delay }: { value: number; max: number; color: string; on: boolean; delay: number }) {
  const pct = on ? (value / max) * 100 : 0;
  return (
    <span
      className="pairs-bar"
      style={{ height: `max(3px, ${pct}%)`, background: value ? color : 'var(--gauge-track)', transitionDelay: `${delay}ms` }}
    />
  );
}

export interface RankItem {
  key: string;
  name: string;
  count: number;
  value: string;
  image?: ReactNode;
}

/** Ranking em blocos, como no app: posição, imagem, nome, total e uma barrinha proporcional ao primeiro. */
export function RankList({ items, color = 'var(--series-planted)', empty }: { items: RankItem[]; color?: string; empty: string }) {
  if (!items.length) return <EmptyState>{empty}</EmptyState>;
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ol className="rank-list">
      {items.map((it, i) => (
        <li key={it.key} className="rank-row" style={{ '--i': i } as CSSProperties}>
          <span className="rank-pos">{i + 1}</span>
          {it.image}
          <span className="rank-body">
            <span className="rank-head">
              <span className="rank-name" title={it.name}>
                {it.name}
              </span>
              <small>{it.value}</small>
            </span>
            <span className="rank-track">
              <span style={{ width: `${(it.count / max) * 100}%`, background: color }} />
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Ranking dentro de um cartão com a alternância para tabela. */
export function RankCard({
  title,
  subtitle,
  items,
  color,
  empty,
  column,
  dimmed,
  className,
}: {
  title: string;
  subtitle?: string;
  items: RankItem[];
  color?: string;
  empty: string;
  /** Nome da coluna de valores na tabela. */
  column: string;
  dimmed?: boolean;
  className?: string;
}) {
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      dimmed={dimmed}
      className={className}
      table={
        <DataTable
          columns={[{ label: 'Nome' }, { label: column, numeric: true }]}
          rows={items.map((i) => [i.name, formatNumber(i.count)])}
        />
      }
    >
      <RankList items={items} color={color} empty={empty} />
    </ChartCard>
  );
}

/** Bloco de cobertura: ícone num círculo, rótulo, "x de y", porcentagem e barra. */
export function CoverageRow({
  icon,
  color,
  label,
  value,
  total,
}: {
  icon: ReactNode;
  color: string;
  label: string;
  value: number;
  total: number;
}) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="coverage-row">
      <span className="coverage-icon" style={{ '--tone': color } as CSSProperties}>
        {icon}
      </span>
      <span className="rank-body">
        <span className="rank-head">
          <small className="coverage-label">{label}</small>
          <small>{pct}%</small>
        </span>
        <strong className="coverage-value">
          {formatNumber(value)} de {formatNumber(total)}
        </strong>
        <span className="rank-track">
          <span style={{ width: `${pct}%`, background: color }} />
        </span>
      </span>
    </div>
  );
}
