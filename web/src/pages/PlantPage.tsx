import { Link, useParams } from 'react-router';
import { Calendar, Crosshair, ExternalLink, Finished, History, MapPin, Leaf, Timer } from '../lib/icons';
import { Timeline } from '../components/charts/Timeline';
import { FertilizerIcon, NucleoIcon, PlantIcon } from '../components/icons';
import { FeatureCard, RouteLine, StatusPill, TagPill, TrailCard } from '../components/MapCards';
import { PanelColumn, PanelHeader, PanelSection, usePeriodQuery } from '../components/Panel';
import { EmptyState, ErrorState, IconCircle, LoadingState, RefreshButton, StatTile, StatusIcon } from '../components/ui';
import { api, type NucleoStats, type PlantDetail } from '../lib/api';
import { daysBetween, dueText, formatAge, formatDate, formatNumber, formatShortDate, plural } from '../lib/format';
import { useMapControls, useMapScene, type MapPin as ScenePin } from '../lib/mapScene';
import { statusMeta } from '../lib/status';
import { usePeriod } from '../lib/usePeriod';
import { useQuery } from '../lib/useQuery';

/** Folhas apagadas no fundo da capa (posição em %, tamanho em px), como na arte do topo do app. */
const COVER_LEAVES = [
  { x: 8, y: 22, size: 64, rotate: -28, opacity: 0.05 },
  { x: 30, y: 55, size: 38, rotate: 40, opacity: 0.04 },
  { x: 62, y: 30, size: 50, rotate: 12, opacity: 0.035 },
  { x: 86, y: 62, size: 72, rotate: -52, opacity: 0.05 },
  { x: 48, y: 82, size: 44, rotate: 70, opacity: 0.035 },
];

/**
 * O ciclo de adubamento como a linha de um ponto a outro: do último adubamento ao próximo, com a planta
 * no ponto de hoje. Sem adubamento, vai do plantio até agora; finalizada, do plantio ao fim.
 */
function cycleOf(p: PlantDetail, now = Date.now()) {
  if (p.status === 'FINALIZADA') {
    return {
      progress: 1,
      from: { label: 'Plantada', value: formatShortDate(p.plantedAt) },
      to: { label: 'Finalizada', value: formatShortDate(p.finishedAt) },
    };
  }
  if (!p.lastFertilizationAt || !p.nextFertilizationAt) {
    return {
      progress: 1,
      from: { label: 'Plantada', value: formatShortDate(p.plantedAt) },
      to: { label: 'Primeiro adubamento', value: 'Pendente' },
    };
  }
  const start = new Date(p.lastFertilizationAt).getTime();
  const end = new Date(p.nextFertilizationAt).getTime();
  return {
    progress: end > start ? (now - start) / (end - start) : 1,
    from: { label: 'Último adubamento', value: formatShortDate(p.lastFertilizationAt) },
    to: { label: 'Próximo', value: formatShortDate(p.nextFertilizationAt) },
  };
}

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

  const finished = p.status === 'FINALIZADA';
  const status = p.fertilizationStatus;
  const tone = status ? statusMeta[status].color : 'var(--text-muted)';
  const mapUrl = hasLocation
    ? `https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=18/${p.latitude}/${p.longitude}`
    : null;
  const { stats } = p;
  const cycle = cycleOf(p);
  const neighborsOnMap = (pins?.length ?? 0) - (hasLocation ? 1 : 0);

  return (
    <PanelColumn
      nucleo={p.nucleo}
      view="mapa"
      label={`Planta ${p.species}`}
      headline={{
        title: p.plantio ? `${p.plantio.name} · Núcleo ${p.nucleo.name}` : `Núcleo ${p.nucleo.name}`,
        facts: [
          hasLocation ? 'Planta em destaque' : 'Planta sem localização',
          plural(Math.max(0, neighborsOnMap), 'vizinha no mapa', 'vizinhas no mapa'),
        ],
      }}
    >
      <PanelHeader
        back={{ to: `/nucleos/${p.nucleo.id}${query}`, label: `Voltar para o núcleo ${p.nucleo.name}` }}
        eyebrow={`Info da planta · Núcleo ${p.nucleo.name}`}
        title={p.species}
        tag={p.plantio ? <TagPill>{p.plantio.name}</TagPill> : null}
        actions={<RefreshButton onClick={reload} fetching={fetching} small />}
      />

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      {/* A foto grande da referência: a da planta, ou a capa verde com folhas quando não há foto */}
      <div className="hero-card">
        {p.photoUrl ? (
          <img className="hero-card-photo" src={p.photoUrl} alt={`Foto da planta ${p.species}`} />
        ) : (
          <div className="cover-art" aria-hidden="true">
            {COVER_LEAVES.map((l, i) => (
              <PlantIcon
                key={i}
                size={l.size}
                className="cover-leaf"
                style={{ left: `${l.x}%`, top: `${l.y}%`, opacity: l.opacity, transform: `translate(-50%, -50%) rotate(${l.rotate}deg)` }}
              />
            ))}
            <PlantIcon size={92} className="cover-plant" />
          </div>
        )}
        <div className="hero-card-chips">
          <span className="hero-chip">
            <Calendar size={14} aria-hidden="true" />
            Plantada em {formatShortDate(p.plantedAt)}
          </span>
          <span className="hero-chip">
            <Leaf size={14} aria-hidden="true" />
            {formatAge(stats.ageDays)}
          </span>
        </div>
      </div>

      <p className="plant-people">
        Plantada por <strong>{p.planterName}</strong>
        {p.monitor ? (
          <>
            {' '}
            · acompanhada por <strong>{p.monitor.name}</strong>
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
          <NucleoIcon size={18} />
          Núcleo
        </Link>
      </div>

      <FeatureCard id="ciclo" title="Adubamento" pill={`A cada ${plural(p.fertilizationPeriodMonths, 'mês', 'meses')}`}>
        <div className="cycle-due">
          <strong>{dueText(p)}</strong>
          <StatusPill status={status} />
        </div>
        <RouteLine
          progress={cycle.progress}
          tone={tone}
          icon={status ? <StatusIcon status={status} size={20} /> : <Finished size={18} aria-hidden="true" />}
          from={cycle.from}
          to={cycle.to}
        />
        {p.address || mapUrl ? (
          <a className="feature-card-row" href={mapUrl ?? undefined} target="_blank" rel="noreferrer" aria-disabled={!mapUrl}>
            <MapPin size={20} className="pin-icon" aria-hidden="true" />
            <span>{p.address ?? `${p.latitude?.toFixed(5)}, ${p.longitude?.toFixed(5)}`}</span>
            {mapUrl ? <ExternalLink size={18} aria-hidden="true" /> : null}
          </a>
        ) : null}
      </FeatureCard>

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

      {/* Os adubamentos como as "últimas viagens" da referência: de onde veio (o anterior ou o plantio) até a data */}
      <PanelSection id="historico-title" title="Histórico de adubamento" count={p.history.length}>
        {p.history.length ? (
          <ul className="trail-list">
            {p.history.map((h, i) => {
              const previous = p.history[i + 1];
              const fromDate = previous ? previous.date : p.plantedAt;
              const gap = daysBetween(fromDate, new Date(h.date));
              return (
                <TrailCard key={h.id}>
                  <span className="trail-card-date">
                    {formatShortDate(h.date)}
                    {h.registeredBy ? ` · por ${h.registeredBy.name}` : ''}
                  </span>
                  <span className="trail-card-top">
                    <span className="trail-card-title">{h.type}</span>
                    <span className="trail-pill">{previous ? `${plural(gap, 'dia', 'dias')} depois` : '1º adubamento'}</span>
                  </span>
                  <span className="trail-card-line">
                    <span className="route-dot" aria-hidden="true" />
                    <span className="trail-card-track" aria-hidden="true" />
                    <span className="route-dot is-end" aria-hidden="true" />
                  </span>
                  <span className="trail-card-foot">
                    <span>{previous ? formatShortDate(previous.date) : `Plantio · ${formatShortDate(p.plantedAt)}`}</span>
                    <span>{formatShortDate(h.date)}</span>
                  </span>
                </TrailCard>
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
