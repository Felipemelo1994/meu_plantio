import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from '../../lib/icons';
import type { MonthlyActivity, StatusCounts } from '../../lib/api';
import { formatNumber, monthLong, monthTick, plural } from '../../lib/format';
import { statusParts } from '../../lib/status';
import { StatusIcon } from '../ui';
import { ChartCard, DataTable } from './ChartCard';
import { niceTicks, smoothPath, useTween, useWidth } from './motion';

/*
 * Gráficos do painel de estatísticas no estilo das referências: rosca com balões de %, barras radiais
 * com "fantasmas" atrás, curvas suaves com totais grandes e área listrada acumulada.
 * Todos animam ao entrar e passam suavemente de um valor para outro quando os dados mudam.
 */

const PLANTED = 'var(--series-planted)';
const FERTILIZED = 'var(--series-fertilized)';
const TAU = Math.PI * 2;
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0);
const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);
const polar = (cx: number, cy: number, r: number, a: number): [number, number] => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M${x0},${y0} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1}`;
}

/** Variação entre o último mês e o anterior, como selo (↑ 20% / ↓ 5% / =). */
export function Delta({ now, before, suffix = 'vs mês anterior' }: { now: number; before: number; suffix?: string }) {
  let tone = 'flat';
  let text = '0%';
  let Icon = Minus;
  if (before === 0 && now > 0) {
    tone = 'up';
    text = 'novo';
    Icon = ArrowUpRight;
  } else if (before > 0 && now !== before) {
    const d = Math.round(((now - before) / before) * 100);
    tone = d > 0 ? 'up' : 'down';
    text = `${Math.abs(d)}%`;
    Icon = d > 0 ? ArrowUpRight : ArrowDownRight;
  }
  return (
    <span className="delta-row">
      <span className={`delta-badge is-${tone}`}>
        <Icon size={12} aria-hidden="true" />
        {text}
      </span>
      {suffix ? <small>{suffix}</small> : null}
    </span>
  );
}

/* ---------------------------------------------------------------- Transições de texto */

/**
 * Número que conta suavemente até o novo valor (ao passar o mouse, trocar de período…),
 * partindo do valor que está na tela, sem pular.
 */
export function AnimatedNumber({
  value,
  format = (n) => formatNumber(Math.round(n)),
  className,
  duration = 750,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
  duration?: number;
}) {
  const [shown] = useTween([value], { duration });
  return (
    <strong className={className} aria-label={format(value)}>
      {format(shown)}
    </strong>
  );
}

/** Texto que troca com um fade curto e um leve deslize, em vez de mudar de repente. */
export function SwapText({ text, className }: { text: string; className?: string }) {
  // O texto antigo esmaece enquanto o novo aparece no mesmo lugar (crossfade), sem sumir de uma vez
  const [state, setState] = useState({ text, next: 1, items: [{ text, id: 0 }] });
  if (state.text !== text) {
    setState((s) => ({
      text,
      next: s.next + 1,
      items: [...s.items.filter((it) => it.text !== text).slice(-1), { text, id: s.next }],
    }));
  }
  const { items } = state;
  useEffect(() => {
    if (items.length < 2) return;
    const t = window.setTimeout(() => setState((s) => ({ ...s, items: s.items.slice(-1) })), 520);
    return () => window.clearTimeout(t);
  }, [items]);
  return (
    <span className={`swap ${className ?? ''}`} aria-label={text}>
      {items.map((it, i) => (
        <span key={it.id} className={i === items.length - 1 ? 'swap-in' : 'swap-out'} aria-hidden="true">
          {it.text}
        </span>
      ))}
    </span>
  );
}

/**
 * Hover "grudento": ao sair de um item espera um pouco antes de limpar. Assim, passar de uma barra
 * para a vizinha (cruzando o vão entre elas) não pisca de volta para o resumo.
 */
function useStickyHover<T>(delay = 260) {
  const [hover, setHoverState] = useState<T | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const enter = (v: T) => {
    window.clearTimeout(timer.current);
    setHoverState(v);
  };
  const leave = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHoverState(null), delay);
  };
  return [hover, enter, leave] as const;
}

/* ---------------------------------------------------------------- Rosca */

/**
 * "Situação das plantas" em rosca: total no centro, balões de % nos segmentos,
 * "Próximas" listrado (para quem não distingue verde e laranja) e legenda com ícone e % grande.
 */
export function DonutCard({ counts, note, className }: { counts: StatusCounts; note?: string; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const parts = statusParts(counts);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const [hover, setHover, clearHover] = useStickyHover<string>();
  const fr = useTween(
    parts.map((p) => (total ? p.value / total : 0)),
    { duration: 1300, stagger: 120 },
  );

  const size = 216;
  const c = size / 2;
  const stroke = 26;
  const r = c - stroke / 2 - 18;
  const gap = 3 / r; // 3px de folga entre os segmentos
  const active = parts.find((p) => p.key === hover);

  let start = -Math.PI / 2;
  const segs = parts.map((p, i) => {
    const sweep = fr[i] * TAU;
    const a0 = start;
    start += sweep;
    const mid = a0 + sweep / 2;
    return { ...p, a0, a1: a0 + sweep, mid, sweep };
  });

  return (
    <ChartCard
      title="Situação das plantas"
      subtitle={note ?? `Situação atual de ${plural(total, 'planta ativa', 'plantas ativas')}`}
      className={className}
      table={
        <DataTable
          columns={[{ label: 'Situação' }, { label: 'Plantas', numeric: true }, { label: '%', numeric: true }]}
          rows={parts.map((p) => [p.label, formatNumber(p.value), `${pct(p.value, total)}%`])}
        />
      }
    >
      <div className="donut-layout">
        <div className="donut" style={{ width: size, height: size }}>
          <svg width={size} height={size} aria-hidden="true">
            <defs>
              <pattern id={`stripe${uid}`} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
                <rect width="7" height="7" fill="var(--status-warning)" />
                <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(0,0,0,0.38)" strokeWidth="3.2" />
              </pattern>
            </defs>
            <circle cx={c} cy={c} r={r} fill="none" stroke="var(--gauge-track)" strokeWidth={stroke} />
            <circle cx={c} cy={c} r={r - stroke / 2 - 10} fill="none" stroke="var(--hairline)" strokeDasharray="2 5" />
            {segs.map((s) =>
              s.sweep > gap * 1.5 ? (
                <path
                  key={s.key}
                  d={arcPath(c, c, r, s.a0 + gap / 2, s.a1 - gap / 2)}
                  fill="none"
                  stroke={s.key === 'PROXIMA' ? `url(#stripe${uid})` : s.color}
                  strokeWidth={stroke}
                  className={`donut-seg${hover && hover !== s.key ? ' is-faded' : ''}${hover === s.key ? ' is-active' : ''}`}
                  style={{ '--tone': s.color } as CSSProperties}
                  onPointerEnter={() => setHover(s.key)}
                  onPointerLeave={clearHover}
                />
              ) : null,
            )}
          </svg>
          {segs.map((s) =>
            s.value ? (
              <span
                key={s.key}
                className={`donut-callout${hover && hover !== s.key ? ' is-faded' : ''}`}
                style={{
                  left: polar(c, c, r + stroke / 2 + 4, s.mid)[0],
                  top: polar(c, c, r + stroke / 2 + 4, s.mid)[1],
                  opacity: fr.every((f, i) => Math.abs(f - (total ? parts[i].value / total : 0)) < 0.01) ? 1 : 0,
                }}
              >
                {pct(s.value, total)}%
              </span>
            ) : null,
          )}
          <div className="donut-center">
            <AnimatedNumber className="mono-figure" value={active ? active.value : total} />
            <SwapText className="donut-pill" text={active ? active.label : 'Plantas ativas'} />
          </div>
        </div>
        <ul className="donut-legend">
          {parts.map((p) => (
            <li
              key={p.key}
              className={hover && hover !== p.key ? 'is-faded' : undefined}
              onPointerEnter={() => setHover(p.key)}
              onPointerLeave={clearHover}
            >
              <span className="legend-icon" style={{ '--tone': p.color } as CSSProperties}>
                <StatusIcon status={p.key} size={16} />
              </span>
              <span className="legend-text">
                <span>{p.label}</span>
                <small>{plural(p.value, 'planta', 'plantas')}</small>
              </span>
              <strong className="mono-figure">
                {pct(p.value, total)}
                <small>%</small>
              </strong>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}

/* ---------------------------------------------------------------- Barras radiais */

export interface RadialBar {
  key: string;
  /** 0–1: comprimento da barra. */
  fraction: number;
  color: string;
  label: string;
  sub: string;
  onClick?: () => void;
}

export interface SideStat {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: string;
}

function SideStats({ stats }: { stats: SideStat[] }) {
  return (
    <dl className="side-stats">
      {stats.map((s) => (
        <div key={s.label} style={s.tone ? ({ '--tone': s.tone } as CSSProperties) : undefined}>
          <dt>{s.label}</dt>
          <dd className="mono-figure">{s.value}</dd>
          {s.sub ? <dd className="side-sub">{s.sub}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/**
 * Barras que saem do centro em volta de um círculo, com a barra "fantasma" (cheia) atrás e brilho.
 * Passar o mouse numa barra mostra o detalhe dela no centro.
 */
export function RadialBarsCard({
  title,
  subtitle,
  bars,
  center,
  left,
  right,
  table,
  className,
  dimmed,
  legend,
}: {
  title: string;
  subtitle?: ReactNode;
  bars: RadialBar[];
  /** O número do centro conta suavemente de um valor para o outro; `format` escreve o valor. */
  center: { label: string; value: number; format?: (n: number) => string; sub?: string };
  left: SideStat[];
  right: SideStat[];
  table: ReactNode;
  className?: string;
  dimmed?: boolean;
  legend?: ReactNode;
}) {
  const [hover, setHover, clearHover] = useStickyHover<number>();
  const anim = useTween(
    bars.map((b) => clamp01(b.fraction)),
    { duration: 900, stagger: Math.min(45, 700 / Math.max(bars.length, 1)) },
  );
  const size = 236;
  const c = size / 2;
  const r0 = 62;
  const r1 = c - 8;
  const n = Math.max(bars.length, 1);
  const slot = TAU / n;
  const thick = Math.max(4, Math.min(22, slot * r0 * 0.58));
  const cur = hover != null ? bars[hover] : null;

  return (
    <ChartCard title={title} subtitle={subtitle} className={className} dimmed={dimmed} table={table}>
      <div className="radial-layout">
        <SideStats stats={left} />
        <div className="radial" style={{ width: size, height: size }}>
          <svg width={size} height={size} role="img" aria-label={title}>
            <circle cx={c} cy={c} r={r0 - 10} fill="none" stroke="var(--hairline)" strokeDasharray="2 5" />
            {bars.map((b, i) => {
              const a = -Math.PI / 2 + i * slot + slot / 2;
              const [gx0, gy0] = polar(c, c, r0, a);
              const [gx1, gy1] = polar(c, c, r1, a);
              const len = (r1 - r0) * anim[i];
              const [x1, y1] = polar(c, c, r0 + Math.max(len, 0.01), a);
              const faded = hover != null && hover !== i;
              return (
                <g
                  key={b.key}
                  className={`radial-bar${faded ? ' is-faded' : ''}${b.onClick ? ' is-link' : ''}`}
                  style={{ '--tone': b.color } as CSSProperties}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={clearHover}
                  onFocus={() => setHover(i)}
                  onBlur={clearHover}
                  onClick={b.onClick}
                  onKeyDown={(e) => {
                    if (b.onClick && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      b.onClick();
                    }
                  }}
                  tabIndex={b.onClick ? 0 : undefined}
                  role={b.onClick ? 'link' : undefined}
                  aria-label={`${b.label}: ${b.sub}`}
                >
                  <line x1={gx0} y1={gy0} x2={gx1} y2={gy1} className="radial-ghost" strokeWidth={thick} />
                  {anim[i] > 0.005 ? (
                    <line x1={gx0} y1={gy0} x2={x1} y2={y1} className="radial-fill" strokeWidth={thick} stroke={b.color} />
                  ) : null}
                  <line x1={gx0} y1={gy0} x2={gx1} y2={gy1} className="radial-hit" strokeWidth={Math.max(thick + 6, 14)} />
                </g>
              );
            })}
          </svg>
          <div className="radial-center" aria-live="polite">
            <SwapText className="radial-label" text={cur ? cur.label : center.label} />
            <AnimatedNumber
              className="mono-figure"
              value={cur ? clamp01(cur.fraction) * 100 : center.value}
              format={cur ? (n) => `${Math.round(n)}%` : center.format}
            />
            <SwapText className="radial-sub" text={cur ? cur.sub : (center.sub ?? '')} />
          </div>
        </div>
        <SideStats stats={right} />
      </div>
      {legend}
    </ChartCard>
  );
}

/* ---------------------------------------------------------------- Curvas suaves */

const CHART_H = 188;

/**
 * Plantios e adubações por mês em curvas suaves: totais grandes em cima (que servem de legenda),
 * grade tracejada, valor no fim de cada linha e linha de mira com os números do mês.
 */
export function CurvesCard({
  monthly,
  months,
  dimmed,
  className,
}: {
  monthly: MonthlyActivity[];
  months: number;
  dimmed?: boolean;
  className?: string;
}) {
  const series = [
    { key: 'planted' as const, label: 'Plantios', one: 'plantio', many: 'plantios', color: PLANTED },
    { key: 'fertilizations' as const, label: 'Adubações', one: 'adubação', many: 'adubações', color: FERTILIZED },
  ];
  const totals = series.map((s) => monthly.reduce((sum, m) => sum + m[s.key], 0));
  const last = monthly[monthly.length - 1];
  const prev = monthly[monthly.length - 2];
  const shownTotals = useTween(totals, { duration: 1200 });

  return (
    <ChartCard
      title="Atividade por mês"
      subtitle={`Últimos ${months} meses`}
      className={className}
      dimmed={dimmed}
      table={
        <DataTable
          columns={[{ label: 'Mês' }, { label: 'Plantios', numeric: true }, { label: 'Adubações', numeric: true }]}
          rows={monthly.map((m) => [monthLong(m.month), formatNumber(m.planted), formatNumber(m.fertilizations)])}
        />
      }
    >
      <div className="curve-totals">
        {series.map((s, i) => (
          <div key={s.key} className="curve-total">
            <span className="curve-name">
              <i style={{ background: s.color }} />
              {s.label}
            </span>
            <strong className="mono-figure">{formatNumber(Math.round(shownTotals[i]))}</strong>
            {last ? <Delta now={last[s.key]} before={prev?.[s.key] ?? 0} /> : null}
          </div>
        ))}
      </div>
      <CurvesPlot monthly={monthly} series={series} />
    </ChartCard>
  );
}

function CurvesPlot({
  monthly,
  series,
}: {
  monthly: MonthlyActivity[];
  series: { key: 'planted' | 'fertilizations'; label: string; one: string; many: string; color: string }[];
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = monthly.length;
  const raw = series.flatMap((s) => monthly.map((m) => m[s.key]));
  const vals = useTween(raw, { duration: 1300 });
  const { ticks, top } = niceTicks(Math.max(...raw, 1), 3);
  const pad = { l: 30, r: 34, t: 14, b: 30 };
  const iw = Math.max(width - pad.l - pad.r, 40);
  const ih = CHART_H - pad.t - pad.b;
  const x = (i: number) => pad.l + (n > 1 ? (i / (n - 1)) * iw : iw / 2);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const lines = series.map((s, si) => {
    const pts = monthly.map((_, i) => [x(i), y(vals[si * n + i] ?? 0)] as [number, number]);
    return { ...s, pts, d: smoothPath(pts) };
  });
  // Rótulos do fim das linhas: afasta os dois se ficarem um sobre o outro
  const ends = lines.map((l) => l.pts[n - 1]?.[1] ?? 0);
  if (ends.length === 2 && Math.abs(ends[0] - ends[1]) < 16) {
    const midY = (ends[0] + ends[1]) / 2;
    const up = ends[0] <= ends[1] ? 0 : 1;
    ends[up] = midY - 8;
    ends[1 - up] = midY + 8;
  }
  const every = n > 12 ? 3 : n > 6 ? 2 : 1;
  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    setHover(Math.round(Math.min(Math.max(n > 1 ? (px / box.width) * (n - 1) : 0, 0), n - 1)));
  };
  const cur = hover != null ? monthly[hover] : null;

  return (
    <div className="curves" ref={ref}>
      <svg width={width} height={CHART_H} role="img" aria-label="Plantios e adubações por mês">
        <defs>
          {lines.map((l) => (
            <linearGradient key={l.key} id={`area${uid}${l.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={l.color} stopOpacity="0.22" />
              <stop offset="1" stopColor={l.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} className="dash-grid-line" />
            <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="mono-axis">
              {formatNumber(t)}
            </text>
          </g>
        ))}
        {monthly.map((m, i) =>
          i === hover || (n - 1 - i) % every === 0 ? (
            <text key={m.month} x={x(i)} y={CHART_H - 8} textAnchor="middle" className={`mono-axis${i === hover ? ' is-active' : ''}`}>
              {monthTick(m.month)}
            </text>
          ) : null,
        )}
        {lines.map((l) => (
          <path
            key={`a${l.key}`}
            d={`${l.d} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`}
            fill={`url(#area${uid}${l.key})`}
            className="curve-area"
          />
        ))}
        {lines.map((l) => (
          <path key={l.key} d={l.d} pathLength={1} fill="none" stroke={l.color} className="curve-line" />
        ))}
        {lines.map((l, li) =>
          n ? (
            <g key={`e${l.key}`} className="curve-end">
              <circle cx={x(n - 1)} cy={l.pts[n - 1][1]} r={4.5} fill={l.color} className="mark-ring" />
              <text x={x(n - 1) + 9} y={ends[li]} dy="0.32em" className="mono-end">
                {formatNumber(monthly[n - 1][l.key])}
              </text>
            </g>
          ) : null,
        )}
        {cur && hover != null ? (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={pad.t - 6} y2={pad.t + ih} className="crosshair" />
            {lines.map((l) => (
              <circle key={l.key} cx={x(hover)} cy={l.pts[hover][1]} r={5} fill={l.color} className="mark-ring" />
            ))}
          </g>
        ) : null}
        <rect
          x={pad.l - 10}
          y={0}
          width={iw + 20}
          height={CHART_H}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {cur && hover != null ? (
        <div className="pill-tooltip" style={{ left: Math.min(Math.max(x(hover), 80), width - 80), top: pad.t - 6 }} role="status">
          <strong>{monthLong(cur.month)}</strong>
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} />
              {plural(cur[s.key], s.one, s.many)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- Área listrada acumulada */

/**
 * Total de plantas cadastradas no fim de cada mês (área listrada), com marcadores quadrados,
 * mira tracejada, balão com o valor, meses em pílulas e médias no rodapé.
 */
export function CumulativeCard({
  monthly,
  total,
  months,
  dimmed,
  className,
}: {
  monthly: MonthlyActivity[];
  /** Plantas cadastradas hoje (ativas + finalizadas). */
  total: number;
  months: number;
  dimmed?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = monthly.length;
  // Volta do total de hoje tirando os plantios dos meses seguintes
  const cum: number[] = [];
  let acc = total;
  for (let i = n - 1; i >= 0; i--) {
    cum[i] = acc;
    acc -= monthly[i].planted;
  }
  const startTotal = acc;
  const vals = useTween(cum, { duration: 1300, stagger: 40 });
  const { ticks, top } = niceTicks(Math.max(...cum, 1), 3);
  const H = 196;
  const pad = { l: 30, r: 16, t: 34, b: 36 };
  const iw = Math.max(width - pad.l - pad.r, 40);
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (n > 1 ? (i / (n - 1)) * iw : iw / 2);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const pts = vals.map((v, i) => [x(i), y(v)] as [number, number]);
  const line = smoothPath(pts);
  const shown = hover ?? n - 1;
  const every = n > 12 ? 3 : n > 6 ? 2 : 1;
  const plantedSum = monthly.reduce((s, m) => s + m.planted, 0);
  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(Math.round(Math.min(Math.max(n > 1 ? ((e.clientX - box.left) / box.width) * (n - 1) : 0, 0), n - 1)));
  };

  return (
    <ChartCard
      title="Plantas cadastradas"
      subtitle="Total acumulado no fim de cada mês"
      className={className}
      dimmed={dimmed}
      table={
        <DataTable
          columns={[{ label: 'Mês' }, { label: 'Novos plantios', numeric: true }, { label: 'Total no fim do mês', numeric: true }]}
          rows={monthly.map((m, i) => [monthLong(m.month), formatNumber(m.planted), formatNumber(cum[i])])}
        />
      }
    >
      <div className="cumulative" ref={ref}>
        <svg width={width} height={H} role="img" aria-label="Total de plantas cadastradas por mês">
          <defs>
            <pattern id={`hatch${uid}`} patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke={PLANTED} strokeWidth="2.4" strokeOpacity="0.55" />
            </pattern>
            <linearGradient id={`fade${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="1" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.15" />
            </linearGradient>
            <mask id={`mask${uid}`}>
              <rect x="0" y="0" width={width} height={H} fill={`url(#fade${uid})`} />
            </mask>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} className="dash-grid-line" />
              <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="mono-axis">
                {formatNumber(t)}
              </text>
            </g>
          ))}
          {n ? (
            <path
              d={`${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`}
              fill={`url(#hatch${uid})`}
              mask={`url(#mask${uid})`}
              className="curve-area"
            />
          ) : null}
          <path d={line} pathLength={1} fill="none" stroke={PLANTED} className="curve-line" />
          <line x1={x(shown)} x2={x(shown)} y1={pts[shown]?.[1] ?? 0} y2={pad.t + ih} className="crosshair" />
          {pts.map(([px, py], i) => (
            <rect
              key={monthly[i].month}
              x={px - 4.5}
              y={py - 4.5}
              width={9}
              height={9}
              rx={2}
              className={`square-mark${i === shown ? ' is-active' : ''}`}
              style={{ animationDelay: `${300 + i * 50}ms` }}
            />
          ))}
          {monthly.map((m, i) =>
            i === shown || (n - 1 - i) % every === 0 ? (
              <g key={m.month} className={`month-pill${i === shown ? ' is-active' : ''}`}>
                <rect x={x(i) - 20} y={H - 26} width={40} height={20} rx={10} />
                <text x={x(i)} y={H - 16} dy="0.34em" textAnchor="middle">
                  {monthTick(m.month)}
                </text>
              </g>
            ) : null,
          )}
          <rect
            x={pad.l - 10}
            y={0}
            width={iw + 20}
            height={H - 30}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {n ? (
          <div className="value-pill" style={{ left: Math.min(Math.max(x(shown), 50), width - 50), top: (pts[shown]?.[1] ?? 0) - 12 }}>
            {formatNumber(cum[shown])} <small>plantas</small>
          </div>
        ) : null}
      </div>
      <div className="chart-footer-stats">
        <div>
          <small>Início do período</small>
          <strong className="mono-figure">{formatNumber(startTotal)}</strong>
        </div>
        <div>
          <small>Hoje</small>
          <strong className="mono-figure">{formatNumber(total)}</strong>
          <Delta now={total} before={startTotal} suffix={`em ${months} meses`} />
        </div>
        <div>
          <small>Plantios por mês</small>
          <strong className="mono-figure">{(n ? plantedSum / n : 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</strong>
          <span className="delta-row">
            <small>média do período</small>
          </span>
        </div>
      </div>
    </ChartCard>
  );
}

/** Cabeçalho de seção que ocupa a linha inteira da grade (título + controles). */
export function DashSection({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="section-header dash-section">
      <h2 id={id}>{title}</h2>
      {children}
    </div>
  );
}
