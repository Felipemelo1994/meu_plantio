import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from '../lib/icons';
import type { FertilizationStatus } from '../lib/api';
import { statusMeta } from '../lib/status';
import landscape from '../assets/splash/splash-bg.webp';

/*
 * Cartões das telas do mapa, no estilo da referência: um título solto sobre o mapa, um cartão claro em destaque
 * (o "Last ride") com a linha de um ponto a outro, e cartões escuros com traçado de ruas (o "Latest journeys").
 */

/** Título sobre o mapa, à direita do painel ("Nearby now · 19 bikes"). Some no celular, onde o painel cobre o mapa. */
export function MapHeadline({ title, facts }: { title: string; facts: string[] }) {
  return (
    <div className="map-headline" key={title}>
      <p className="map-headline-title">{title}</p>
      <p className="map-headline-facts">
        {facts.map((f) => (
          <span key={f}>{f}</span>
        ))}
      </p>
    </div>
  );
}

/** Etiqueta ao lado do título do painel (o "Bike #2841"). */
export function TagPill({ children }: { children: ReactNode }) {
  return <span className="tag-pill">{children}</span>;
}

/** Capa com a paisagem e o número grande por cima (a foto grande da referência, no início). */
export function LandscapeHero({ children }: { children: ReactNode }) {
  return (
    <div className="hero-card is-landscape" style={{ '--hero-image': `url(${landscape})` } as CSSProperties}>
      <div className="hero-card-text">{children}</div>
    </div>
  );
}

/** Cartão claro em destaque, com o título à esquerda e uma pílula à direita. */
export function FeatureCard({
  id,
  title,
  pill,
  children,
  footer,
}: {
  id: string;
  title: string;
  pill?: ReactNode;
  children: ReactNode;
  footer?: { to: string; label: string };
}) {
  return (
    <section className="feature-card" aria-labelledby={id}>
      <div className="feature-card-head">
        <h2 id={id}>{title}</h2>
        {pill ? <span className="feature-pill">{pill}</span> : null}
      </div>
      {children}
      {footer ? (
        <Link className="feature-card-link" to={footer.to}>
          {footer.label}
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ) : null}
    </section>
  );
}

/**
 * A linha de um ponto a outro, com o ícone onde se está entre eles (`progress` de 0 a 1).
 * O trecho já percorrido fica na cor do status; o resto, tracejado.
 */
export function RouteLine({
  progress,
  icon,
  tone,
  from,
  to,
}: {
  progress: number;
  icon: ReactNode;
  tone: string;
  from: { label: string; value: string };
  to: { label: string; value: string };
}) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return (
    <div className="route" style={{ '--progress': `${(p * 100).toFixed(1)}%`, '--tone': tone } as CSSProperties}>
      <div className="route-line" aria-hidden="true">
        <span className="route-dot" />
        <span className="route-track">
          <span className="route-done" />
        </span>
        <span className="route-dot is-end" />
        <span className="route-marker">{icon}</span>
      </div>
      <div className="route-ends">
        <span>
          <small>{from.label}</small>
          <strong>{from.value}</strong>
        </span>
        <span className="is-end">
          <small>{to.label}</small>
          <strong>{to.value}</strong>
        </span>
      </div>
    </div>
  );
}

/** Pílula com a bolinha e o nome do status (a cor nunca vem sozinha). */
export function StatusPill({ status }: { status: FertilizationStatus | null }) {
  const tone = status ? statusMeta[status].color : 'var(--text-muted)';
  return (
    <span className="status-pill" style={{ '--tone': tone } as CSSProperties}>
      {status ? statusMeta[status].label : 'Finalizada'}
    </span>
  );
}

/** Cartão escuro com o traçado de ruas ao fundo. Vira link quando tem `to`. */
export function TrailCard({
  to,
  onHover,
  className = '',
  children,
}: {
  to?: string;
  onHover?: (active: boolean) => void;
  className?: string;
  children: ReactNode;
}) {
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
        <Link to={to} className={`trail-card is-link ${className}`}>
          {children}
        </Link>
      ) : (
        <div className={`trail-card ${className}`}>{children}</div>
      )}
    </li>
  );
}
