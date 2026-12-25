import { Link, useParams } from 'react-router';
import { Calendar, Crosshair, ExternalLink, Finished, History, MapPin, Leaf, Timer } from '../lib/icons';
import { Timeline } from '../components/charts/Timeline';
import { FertilizerIcon, PlantIcon } from '../components/icons';
import { PanelColumn, PanelHeader, PanelSection, usePeriodQuery } from '../components/Panel';
import { EmptyState, ErrorState, IconCircle, ListRow, LoadingState, RefreshButton, StatTile, StatusIcon } from '../components/ui';
import { api, type NucleoStats } from '../lib/api';
import { daysBetween, dueText, formatAge, formatDate, formatNumber, plural } from '../lib/format';
import { useMapControls, useMapScene, type MapPin as ScenePin } from '../lib/mapScene';
import { statusMeta } from '../lib/status';
import { usePeriod } from '../lib/usePeriod';
import { useQuery } from '../lib/useQuery';

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "8 jan 2026", como no app. */
const shortDate = (d: Date) => `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;

/** Folhas apagadas no fundo da capa (posição em %, tamanho em px), como na arte do topo do app. */
const COVER_LEAVES = [
  { x: 8, y: 22, size: 64, rotate: -28, opacity: 0.05 },
  { x: 30, y: 55, size: 38, rotate: 40, opacity: 0.04 },
  { x: 62, y: 30, size: 50, rotate: 12, opacity: 0.035 },
  { x: 86, y: 62, size: 72, rotate: -52, opacity: 0.05 },
  { x: 48, y: 82, size: 44, rotate: 70, opacity: 0.035 },
];

/** Uma planta: a tela "Info da planta" do app, aberta no painel, com o mapa centralizado nela. */
export function PlantPage() {
  const { id = '' } = useParams();
  const [months] = usePeriod();
  const query = usePeriodQuery();
  const controls = useMapControls();
  const { data: p, error, fetching, reload } = useQuery(() => api.plant(id), `plant:${id}`);

  // As outras plantas do núcleo ficam no mapa ao redor (normalmente já estão no cache).
  const nucleoId = p?.nucleo.id ?? '';
  const neighbors = useQuery<NucleoStats | null>(
    () => (nucleoId ? api.nucleoStats(nucleoId, months) : Promise.resolve(null)),
    `nucleo:${nucleoId}`,
    String(months),
  );

  const hasLocation = p?.latitude != null && p?.longitude != null;
  let pins: ScenePin[] | null = null;
  if (p) {
    const self: ScenePin[] = hasLocation
      ? [{ id: p.id, latitude: p.latitude!, longitude: p.longitude!, status: p.fertilizationStatus, title: p.species, subtitle: dueText(p), photoUrl: p.photoUrl }]
      : [];
    const others: ScenePin[] = (neighbors.data?.plants ?? [])
      .filter((n) => n.id !== p.id && n.status === 'ATIVA' && n.latitude != null && n.longitude != null)
      .map((n) => ({
        id: n.id,
        latitude: n.latitude!,
        longitude: n.longitude!,
        status: n.fertilizationStatus,
        title: n.species,
        subtitle: dueText(n),
        photoUrl: n.photoUrl,
      }));
    pins = [...others, ...self];
  }
  useMapScene({ nucleoId: p ? p.nucleo.id : undefined, pins, areas: neighbors.data?.areas, selectedId: id, fitKey: `plant:${id}` });

  if (!p) {
    return (
      <PanelColumn nucleo={undefined} view="mapa" label="Planta">
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState />}
      </PanelColumn>
    );
  }

  const planted = new Date(p.plantedAt);
  const finished = p.status === 'FINALIZADA';
  const status = p.fertilizationStatus;
  const tone = status ? statusMeta[status].color : 'var(--text-muted)';
  const ink = status ? `var(--status-${status === 'ADUBADA' ? 'good' : status === 'PROXIMA' ? 'warning' : 'critical'}-ink)` : 'var(--text-muted)';
  const mapUrl = hasLocation
    ? `https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=18/${p.latitude}/${p.longitude}`
    : null;
  const { stats } = p;

  return (
    <PanelColumn nucleo={p.nucleo} view="mapa" label={`Planta ${p.species}`}>
      <PanelHeader
        back={{ to: `/nucleos/${p.nucleo.id}${query}`, label: `Voltar para o núcleo ${p.nucleo.name}` }}
        eyebrow={p.plantio ? `Núcleo ${p.nucleo.name} · ${p.plantio.name}` : `Núcleo ${p.nucleo.name}`}
        title="Info da planta"
        actions={<RefreshButton onClick={reload} fetching={fetching} small />}
      />

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      {/* Topo como no app: capa verde, foto redonda com anel sobreposta à base da capa, nome, status e data
          com ícones, e quem plantou e quem acompanha */}
      <div className="cover-header">
        <div className="cover-art" aria-hidden="true">
          {COVER_LEAVES.map((l, i) => (
            <PlantIcon
              key={i}
              size={l.size}
              className="cover-leaf"
              style={{ left: `${l.x}%`, top: `${l.y}%`, opacity: l.opacity, transform: `translate(-50%, -50%) rotate(${l.rotate}deg)` }}
            />
          ))}
        </div>
        <div className="cover-ring">
          {p.photoUrl ? (
            <img className="cover-photo" src={p.photoUrl} alt={`Foto da planta ${p.species}`} />
          ) : (
            <span className="cover-photo is-empty">
              <PlantIcon size={64} />
            </span>
          )}
        </div>
      </div>

      <div className="plant-heading">
        <h2 className="plant-name">{p.species}</h2>
        <p className="cover-meta">
          {status || finished ? (
            <span className="cover-meta-item">
              {status ? <StatusIcon status={status} size={15} /> : <Finished size={15} color="var(--text-muted)" aria-hidden="true" />}
              {finished ? 'Finalizada' : statusMeta[status!].label}
            </span>
          ) : null}
          <span className="cover-meta-item">
            <Calendar size={15} color="var(--status-warning)" aria-hidden="true" />
            Plantada em {shortDate(planted)}
          </span>
        </p>
        <p className="cover-about">
          Plantada por {p.planterName}
          {p.monitor ? (
            <>
              <br />
              Acompanhada por {p.monitor.name}
            </>
          ) : null}
        </p>
        <div className="plant-actions">
          {hasLocation ? (
            <button type="button" className="button-primary" onClick={() => controls.focus(p.id)}>
              <Crosshair size={18} aria-hidden="true" />
              Centralizar
            </button>
          ) : null}
          <Link className="button-secondary" to={`/nucleos/${p.nucleo.id}${query}`}>
            <PlantIcon size={18} />
            Núcleo
          </Link>
        </div>
      </div>

      <section className="card status-card" aria-label="Situação de adubamento">
        <div className="status-card-head">
          <IconCircle tone={tone} size={54}>
            {status ? <StatusIcon status={status} size={26} /> : <Finished size={24} />}
          </IconCircle>
          <div>
            <p className="status-card-title">{dueText(p)}</p>
            <p className="status-card-label" style={{ color: ink }}>
              {status ? statusMeta[status].label : 'Finalizada'}
            </p>
          </div>
        </div>

        {p.address || mapUrl ? (
          <a className="status-card-row" href={mapUrl ?? undefined} target="_blank" rel="noreferrer" aria-disabled={!mapUrl}>
            <MapPin size={20} className="pin-icon" aria-hidden="true" />
            <span>{p.address ?? `${p.latitude?.toFixed(5)}, ${p.longitude?.toFixed(5)}`}</span>
            {mapUrl ? <ExternalLink size={18} aria-hidden="true" /> : null}
          </a>
        ) : null}

        <p className="status-card-text">
          Adubar a cada {p.fertilizationPeriodMonths} meses.{' '}
          {p.lastFertilizationAt ? `Último adubamento em ${formatDate(p.lastFertilizationAt)}` : 'Ainda não foi adubada'}
          {p.nextFertilizationAt ? `, próximo em ${formatDate(p.nextFertilizationAt)}` : ''}.
          {p.monitor ? ` Acompanhada por ${p.monitor.name}.` : ''}
        </p>
      </section>

      {finished ? (
        <section className="card finish-card">
          <IconCircle tone="var(--status-critical)" size={46}>
            <Finished size={22} />
          </IconCircle>
          <div>
            <strong>Finalizada em {formatDate(p.finishedAt)}</strong>
            <p>
              Motivo: {p.finishReason ?? 'não informado'}
              {p.finishDescription ? ` — ${p.finishDescription}` : ''}
            </p>
          </div>
        </section>
      ) : null}

      <div className="tiles is-compact">
        <StatTile icon={<FertilizerIcon size={22} />} value={formatNumber(stats.fertilizationsCount)} label="Adubações" />
        <StatTile
          icon={<Timer size={22} />}
          value={stats.averageIntervalDays != null ? plural(stats.averageIntervalDays, 'dia', 'dias') : '—'}
          label="Intervalo médio"
          hint={stats.averageIntervalDays == null ? 'Precisa de 2 adubações' : undefined}
        />
        <StatTile
          icon={<History size={22} />}
          value={stats.daysSinceLastFertilization != null ? plural(stats.daysSinceLastFertilization, 'dia', 'dias') : '—'}
          label="Desde a última"
        />
        <StatTile icon={<Leaf size={22} />} value={formatAge(stats.ageDays)} label="Idade" />
      </div>

      <PanelSection id="timeline-title" title="Linha do tempo">
        <Timeline
          plantedAt={p.plantedAt}
          finishedAt={p.finishedAt}
          nextFertilizationAt={p.nextFertilizationAt}
          periodMonths={p.fertilizationPeriodMonths}
          history={p.history}
        />
        <p className="panel-note">
          Cada faixa verde cobre os {p.fertilizationPeriodMonths} meses de uma adubação; os vãos são períodos sem adubo em dia.
        </p>
      </PanelSection>

      <PanelSection id="historico-title" title="Histórico de adubamento" count={p.history.length}>
        {p.history.length ? (
          <ul className="list">
            {p.history.map((h, i) => {
              const previous = p.history[i + 1];
              const gap = previous ? daysBetween(previous.date, new Date(h.date)) : null;
              const parts: string[] = [];
              if (h.registeredBy) parts.push(`por ${h.registeredBy.name}`);
              if (gap != null) parts.push(`${plural(gap, 'dia', 'dias')} depois`);
              if (!parts.length) parts.push('Adubamento');
              return (
                <ListRow
                  key={h.id}
                  icon={
                    <IconCircle size={46}>
                      <FertilizerIcon size={22} />
                    </IconCircle>
                  }
                  title={h.type}
                  subtitle={parts.join(' · ')}
                  trailing={<span className="trailing-date">{formatDate(h.date)}</span>}
                />
              );
            })}
          </ul>
        ) : (
          <EmptyState>Nenhum adubamento registrado.</EmptyState>
        )}
      </PanelSection>
    </PanelColumn>
  );
}
