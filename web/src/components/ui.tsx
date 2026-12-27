import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Refresh } from '../lib/icons';
import type { FertilizationStatus } from '../lib/api';
import { initials } from '../lib/format';
import { LogoLoader } from './LogoLoader';
import { statusMeta } from '../lib/status';
import { PlantIcon } from './icons';

/** Cartão de vidro escuro, base de todas as seções (como os cards do app). */
export function Card({
  children,
  className = '',
  as: Tag = 'section',
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
  'aria-labelledby'?: string;
  'aria-busy'?: boolean;
}) {
  return (
    <Tag className={`card ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, id, to, action }: { title: string; id?: string; to?: string; action?: ReactNode }) {
  return (
    <div className="card-header">
      <h2 id={id}>{title}</h2>
      {action}
      {to ? (
        <Link to={to} className="icon-link" aria-label={`Abrir ${title}`}>
          <ChevronRight size={22} />
        </Link>
      ) : null}
    </div>
  );
}

/** Ícone dentro de um círculo de vidro (listas, cartão de status). */
export function IconCircle({ children, tone, size = 52 }: { children: ReactNode; tone?: string; size?: number }) {
  return (
    <span className="icon-circle" style={{ '--tone': tone ?? 'var(--green)', width: size, height: size } as CSSProperties}>
      {children}
    </span>
  );
}

export function StatusIcon({ status, size = 20 }: { status: FertilizationStatus; size?: number }) {
  const meta = statusMeta[status];
  if (meta.icon === 'plant') return <PlantIcon size={size} style={{ color: meta.color }} />;
  const Icon = meta.icon;
  return <Icon size={size} color={meta.color} aria-hidden="true" />;
}

/** Ícone + texto do status; a cor nunca aparece sozinha. */
export function StatusBadge({ status }: { status: FertilizationStatus }) {
  const meta = statusMeta[status];
  return (
    <span className="status-badge" style={{ '--tone': meta.color } as CSSProperties}>
      <StatusIcon status={status} size={14} />
      {meta.label}
    </span>
  );
}

/** Avatar: foto da pessoa ou iniciais no círculo verde (o "FM" do app). `ring` põe o aro de destaque. */
export function Avatar({ name, uri, size = 44, ring }: { name: string; uri?: string | null; size?: number; ring?: boolean }) {
  return (
    <span className={`avatar${ring ? ' has-ring' : ''}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
      {uri ? <img src={uri} alt="" /> : initials(name)}
    </span>
  );
}

/** Linha de lista com ícone redondo, título, subtítulo e valor à direita (como "Plantas recentes"). */
export function ListRow({
  to,
  icon,
  title,
  subtitle,
  trailing,
  trailingSub,
  extra,
  onHover,
}: {
  to?: string;
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  trailingSub?: ReactNode;
  extra?: ReactNode;
  /** Passar o mouse/focar a linha: usado para destacar o marcador no mapa. */
  onHover?: (active: boolean) => void;
}) {
  const content = (
    <>
      {icon}
      <span className="list-row-main">
        <span className="list-row-title">{title}</span>
        {subtitle ? <span className="list-row-sub">{subtitle}</span> : null}
        {extra}
      </span>
      {trailing !== undefined || trailingSub !== undefined ? (
        <span className="list-row-trailing">
          {trailing}
          {trailingSub ? <span className="list-row-trailing-sub">{trailingSub}</span> : null}
        </span>
      ) : null}
      {to ? <ChevronRight className="list-row-chevron" size={18} aria-hidden="true" /> : null}
    </>
  );
  const hover = onHover
    ? {
        onPointerEnter: () => onHover(true),
        onPointerLeave: () => onHover(false),
        onFocus: () => onHover(true),
        onBlur: () => onHover(false),
      }
    : {};
  return (
    <li {...hover}>
      {to ? (
        <Link to={to} className="list-row is-link">
          {content}
        </Link>
      ) : (
        <div className="list-row">{content}</div>
      )}
    </li>
  );
}

/** Miniatura da planta: foto, quando houver, ou a folha; `badge` põe o ícone do status no canto. */
export function PlantThumb({
  photoUrl,
  status,
  size = 52,
  badge,
}: {
  photoUrl: string | null;
  status: FertilizationStatus | null;
  size?: number;
  badge?: boolean;
}) {
  const tone = status ? statusMeta[status].color : 'var(--text-muted)';
  const thumb = photoUrl ? (
    <span className="icon-circle has-photo" style={{ width: size, height: size }}>
      <img src={photoUrl} alt="" loading="lazy" />
    </span>
  ) : (
    <IconCircle tone={tone} size={size}>
      <PlantIcon size={size * 0.46} />
    </IconCircle>
  );
  if (!badge || !status) return thumb;
  return (
    <span className="thumb-with-badge">
      {thumb}
      <span className="thumb-badge">
        <StatusIcon status={status} size={14} />
      </span>
    </span>
  );
}

/** Indicador de número (cartões quadrados como os atalhos do app). */
export function StatTile({
  icon,
  value,
  label,
  hint,
  tone,
}: {
  icon: ReactNode;
  value: ReactNode;
  label: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="card stat-tile" style={tone ? ({ '--tone': tone } as CSSProperties) : undefined}>
      <span className="stat-tile-icon">{icon}</span>
      <span className="stat-tile-value">{value}</span>
      <span className="stat-tile-label">{label}</span>
      {hint ? <span className="stat-tile-hint">{hint}</span> : null}
    </div>
  );
}

/** Botão redondo de vidro (voltar, atualizar, zoom). */
export function CircleButton({
  label,
  onClick,
  children,
  to,
  small,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  to?: string;
  small?: boolean;
}) {
  const size = small ? ' is-small' : '';
  if (to) {
    return (
      <Link to={to} className={`circle-button${size}`} aria-label={label} title={label}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={`circle-button${size}`} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

/** Atualiza os dados da tela; enquanto busca, o ícone dá lugar ao logo se formando e girando. */
export function RefreshButton({ onClick, fetching, small }: { onClick: () => void; fetching: boolean; small?: boolean }) {
  return (
    <CircleButton label={fetching ? 'Atualizando dados' : 'Atualizar dados'} onClick={onClick} small={small}>
      {fetching ? <LogoLoader size={small ? 24 : 28} /> : <Refresh size={small ? 18 : 20} />}
    </CircleButton>
  );
}

/** Pílulas de filtro (período, status). */
export function Pills<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="pills" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={`pill ${o.value === value ? 'is-active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="state" role="status">
      <LogoLoader />
      {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state state-error" role="alert">
      <p>{message}</p>
      {onRetry ? (
        <button type="button" className="button-secondary" onClick={onRetry}>
          Tentar de novo
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
