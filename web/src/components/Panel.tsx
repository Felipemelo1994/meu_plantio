import { createContext, use, useEffect, useRef, useState, ViewTransition, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router';
import { Check, ChevronDown, ChevronLeft, Finished, MapPin, Search } from '../lib/icons';
import { api, type FertilizationStatus, type Nucleo, type StatusCounts } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatNumber, formatPercent, percentOf } from '../lib/format';
import { STATUS_ORDER, statusMeta } from '../lib/status';
import { useQuery } from '../lib/useQuery';
import { NucleoIcon, PlantIcon } from './icons';
import { MapHeadline } from './MapCards';
import { CircleButton, StatusIcon } from './ui';

export type View = 'mapa' | 'estatisticas';

/** Busca sem diferenciar maiúsculas nem acentos ("cha" encontra "Chacrona"). */
export function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Mantém o período (?meses=) ao trocar de tela. */
export function usePeriodQuery() {
  const [params] = useSearchParams();
  const months = params.get('meses');
  return months ? `?meses=${months}` : '';
}

export function scopePath(nucleoId: string | null, view: View) {
  const base = nucleoId ? `/nucleos/${nucleoId}` : '';
  const suffix = view === 'estatisticas' ? '/estatisticas' : '';
  return base + suffix || '/';
}

/**
 * Lugar do seletor de núcleo na barra do topo, ao lado do logo. A barra fica no Layout, mas quem sabe o núcleo
 * aberto é a tela: a coluna desenha o seletor lá dentro por um portal.
 */
export const ScopeSlotContext = createContext<HTMLElement | null>(null);

/**
 * Coluna da esquerda que flutua sobre o mapa: o título da tela (onde ficava o seletor de núcleo, que subiu
 * para a barra do topo) e o painel de vidro.
 * No celular a barra não tem espaço: o seletor continua logo acima da folha de baixo, e o título some.
 * `wide` é usado pelas estatísticas, que precisam de mais espaço para os gráficos.
 */
export function PanelColumn({
  nucleo,
  view,
  wide,
  label,
  headline,
  children,
}: {
  /** `undefined` enquanto carrega; `null` = todos os núcleos. */
  nucleo: Nucleo | null | undefined;
  view: View;
  wide?: boolean;
  label: string;
  /** Título grande acima do painel, solto sobre o mapa ("Núcleo Jardim do Norte · 22 vizinhas no mapa"). */
  headline?: { title: string; facts: string[] };
  children: ReactNode;
}) {
  const slot = use(ScopeSlotContext);
  return (
    <aside className={`panel-column${wide ? ' is-wide' : ''}`} aria-label={label}>
      {slot ? createPortal(<ScopePicker current={nucleo} view={view} inTopbar />, slot) : null}
      <ScopePicker current={nucleo} view={view} />
      {headline ? <MapHeadline title={headline.title} facts={headline.facts} /> : null}
      {/*
       * Ao trocar de tela (o React Router navega dentro de startTransition), o painel da tela
       * anterior se transforma no da próxima: tamanho e posição animam e o conteúdo troca por cima.
       * O mesmo nome nas duas telas é o que liga um painel ao outro. Estilos em global.css.
       */}
      <ViewTransition name="panel" share="panel-morph" enter="panel-enter" exit="none" update="none">
        <div className="panel">{children}</div>
      </ViewTransition>
    </aside>
  );
}

/**
 * No celular o seletor fica no topo nas telas largas e logo acima da folha nas outras: na troca de tela
 * ele desliza junto com o painel em vez de sumir e reaparecer. No desktop ele não sai do lugar.
 */
function ScopeTransition({ children, off }: { children: ReactNode; off?: boolean }) {
  // Na barra do topo o seletor não sai do lugar; e o nome da transição precisa ser único na página
  if (off) return children;
  return (
    <ViewTransition name="scope-picker" share="scope-morph" enter="none" exit="none" update="none">
      {children}
    </ViewTransition>
  );
}

/** "Núcleo atual" (como o "Current location" da referência). Só o coordenador pode trocar. */
function ScopePicker({ current, view, inTopbar }: { current: Nucleo | null | undefined; view: View; inTopbar?: boolean }) {
  const { isCoordinator, isGeneral, user } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const query = usePeriodQuery();
  const nucleos = useQuery(() => (isCoordinator ? api.nucleos() : Promise.resolve([])), `nucleos:${isCoordinator}`);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const allLabel = isGeneral ? 'Todos os núcleos' : `Toda a ${user?.nucleo?.region.label ?? 'região'}`;
  const name = current === undefined ? 'Carregando…' : current ? current.name : allLabel;
  const content = (
    <>
      <span className="scope-icon">
        {current ? <NucleoIcon size={18} /> : <MapPin size={18} aria-hidden="true" />}
      </span>
      <span className="scope-text">
        <small>{current === null ? 'Região' : 'Núcleo'}</small>
        <strong>{name}</strong>
      </span>
    </>
  );

  if (!isCoordinator) {
    return (
      <ScopeTransition off={inTopbar}>
        <div className="scope-button is-static">{content}</div>
      </ScopeTransition>
    );
  }

  // O Regional só vê os núcleos da própria região; o Geral vê todos, agrupados por região
  const visible = (nucleos.data ?? []).filter((n) => isGeneral || n.region?.id === user?.nucleo?.region.id);
  const groups: { label: string | null; items: { id: string | null; name: string }[] }[] = [
    { label: null, items: [{ id: null, name: allLabel }] },
  ];
  for (const n of visible) {
    const label = n.region ? `${n.region.label} · ${n.region.name}` : 'Sem região';
    let g = groups.find((x) => x.label === label);
    if (!g) groups.push((g = { label, items: [] }));
    g.items.push(n);
  }
  const currentId = current?.id ?? null;
  return (
    <div className="scope" ref={ref}>
      <ScopeTransition off={inTopbar}>
        <button type="button" className="scope-button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
          {content}
          <ChevronDown size={18} className="scope-chevron" aria-hidden="true" />
        </button>
      </ScopeTransition>
      {open ? (
        <div className="scope-menu" role="menu" aria-label="Trocar de núcleo">
          {groups.map((g) => (
            <div key={g.label ?? 'todos'} role="group" aria-label={g.label ?? undefined}>
              {g.label && groups.length > 2 ? <p className="scope-group">{g.label}</p> : null}
              {g.items.map((o) => (
                <Link
                  key={o.id ?? 'todos'}
                  role="menuitem"
                  to={scopePath(o.id, view) + query}
                  className={`scope-option${o.id === currentId ? ' is-current' : ''}`}
                  onClick={() => setOpen(false)}
                >
                  <span>{o.name}</span>
                  {o.id === currentId ? <Check size={16} aria-hidden="true" /> : null}
                </Link>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function PanelHeader({
  back,
  eyebrow,
  title,
  tag,
  subtitle,
  actions,
}: {
  back?: { to: string; label: string };
  eyebrow?: ReactNode;
  title: ReactNode;
  /** Etiqueta ao lado do título (a pílula da referência). */
  tag?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="panel-header">
      {back ? (
        <CircleButton label={back.label} to={back.to} small>
          <ChevronLeft size={22} />
        </CircleButton>
      ) : null}
      <div className="panel-header-text">
        {eyebrow ? <p className="panel-eyebrow">{eyebrow}</p> : null}
        <div className="panel-title-row">
          <h1 className="panel-title">{title}</h1>
          {tag}
        </div>
        {subtitle ? <p className="panel-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="panel-header-actions">{actions}</div> : null}
    </header>
  );
}

/** Título de seção com o link à direita ("Ver todas" da referência). */
export function PanelSection({
  id,
  title,
  count,
  action,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel-section" aria-labelledby={id}>
      <div className="panel-section-head">
        <h2 id={id}>
          {title}
          {count !== undefined ? <span className="panel-count">{formatNumber(count)}</span> : null}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SeeAll({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="see-all">
      {children}
    </Link>
  );
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="search-field">
      <Search size={19} aria-hidden="true" />
      <input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export type StatusFilterValue = 'TODAS' | FertilizationStatus | 'FINALIZADA';

/**
 * Filtro por situação em pílulas com ícone e contagem (os chips do cartão da estação, na referência):
 * serve também de legenda do mapa. Clicar de novo no ativo volta para "Todas".
 */
export function StatusFilter({
  value,
  onChange,
  counts,
  finished,
}: {
  value: StatusFilterValue;
  onChange: (v: StatusFilterValue) => void;
  counts: StatusCounts;
  /** Inclui o círculo "Finalizadas" (só no núcleo, onde a API traz essas plantas). */
  finished?: number;
}) {
  const total = counts.ADUBADA + counts.PROXIMA + counts.NAO_ADUBADA;
  const options: { value: StatusFilterValue; label: string; count: number; hint?: string; icon: ReactNode; tone: string }[] = [
    { value: 'TODAS', label: 'Todas', count: total, hint: 'ativas no mapa', icon: <PlantIcon size={16} />, tone: 'var(--green)' },
    ...STATUS_ORDER.map((s) => ({
      value: s,
      label: statusMeta[s].plural,
      count: counts[s],
      hint: formatPercent(percentOf(counts[s], total)),
      icon: <StatusIcon status={s} size={16} />,
      tone: statusMeta[s].color,
    })),
  ];
  if (finished !== undefined) {
    options.push({ value: 'FINALIZADA', label: 'Finalizadas', count: finished, icon: <Finished size={16} />, tone: 'var(--text-muted)' });
  }
  return (
    <div className="status-chips" role="radiogroup" aria-label="Filtrar por situação de adubamento">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={`status-chip${active ? ' is-active' : ''}`}
            style={{ '--tone': o.tone } as CSSProperties}
            title={o.hint ? `${o.label}: ${o.hint}` : undefined}
            onClick={() => onChange(active && o.value !== 'TODAS' ? 'TODAS' : o.value)}
          >
            <span className="status-chip-icon">{o.icon}</span>
            {o.label}
            <span className="status-chip-count">{formatNumber(o.count)}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface ChipItem {
  value: string;
  label: string;
  count: number;
}

/** Espécies como chips com contagem ("All 15 · Beaches 10" da referência). */
export function speciesChips(species: string[]): ChipItem[] {
  const groups = new Map<string, ChipItem>();
  for (const name of species) {
    const key = normalize(name);
    const g = groups.get(key);
    if (g) g.count += 1;
    else groups.set(key, { value: key, label: name.trim(), count: 1 });
  }
  const sorted = [...groups.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
  return [{ value: '', label: 'Todas', count: species.length }, ...sorted];
}

export function ChipFilter({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: ChipItem[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="chips" role="radiogroup" aria-label={label}>
      {items.map((i) => {
        const active = i.value === value;
        return (
          <button
            key={i.value || 'todas'}
            type="button"
            role="radio"
            aria-checked={active}
            className={`chip${active ? ' is-active' : ''}`}
            onClick={() => onChange(active ? '' : i.value)}
          >
            {i.label}
            <span className="chip-count">{formatNumber(i.count)}</span>
          </button>
        );
      })}
    </div>
  );
}
