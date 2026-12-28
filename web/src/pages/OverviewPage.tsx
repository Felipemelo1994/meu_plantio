import { useMemo, useState } from 'react';
import { StatusBar } from '../components/charts/StatusBar';
import { FeatureCard, LandscapeHero, StatusPill, TagPill, TrailCard } from '../components/MapCards';
import {
  ChipFilter,
  PanelColumn,
  PanelHeader,
  PanelSection,
  SearchField,
  StatusFilter,
  normalize,
  speciesChips,
  usePeriodQuery,
  type StatusFilterValue,
} from '../components/Panel';
import { EmptyState, ErrorState, LoadingState, PlantThumb, RefreshButton } from '../components/ui';
import { api, type StatusCounts } from '../lib/api';
import { useAuth } from '../lib/auth';
import { firstName, formatNumber, formatPercent, formatShortDate, percentOf, plural } from '../lib/format';
import { ChevronRight } from '../lib/icons';
import { regionUfs, useMapControls, useMapScene, type MapPin } from '../lib/mapScene';
import { statusMeta } from '../lib/status';
import { usePeriod } from '../lib/usePeriod';
import { useQuery } from '../lib/useQuery';

const PAGE_SIZE = 30;

/** Início do Coordenador Regional: todos os núcleos no mapa, com filtros por situação e espécie. */
export function OverviewPage() {
  const { user } = useAuth();
  const [months] = usePeriod();
  const query = usePeriodQuery();
  const controls = useMapControls();
  const { data, error, fetching, reload } = useQuery(() => api.overview(months), 'overview', String(months));

  const [status, setStatus] = useState<StatusFilterValue>('TODAS');
  const [species, setSpecies] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const nucleoName = useMemo(() => new Map((data?.nucleos ?? []).map((n) => [n.id, n.name])), [data]);
  const term = normalize(search);
  const points = data?.points ?? [];

  // Cada filtro conta considerando os outros (contagens "facetadas").
  const matchesText = (p: (typeof points)[number]) =>
    !term || normalize(p.species).includes(term) || normalize(nucleoName.get(p.nucleoId) ?? '').includes(term);
  const bySpeciesAndText = points.filter((p) => (!species || normalize(p.species) === species) && matchesText(p));
  const byStatusAndText = points.filter((p) => (status === 'TODAS' || p.fertilizationStatus === status) && matchesText(p));
  const visible = bySpeciesAndText.filter((p) => status === 'TODAS' || p.fertilizationStatus === status);

  const counts: StatusCounts = { ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 };
  for (const p of bySpeciesAndText) counts[p.fertilizationStatus] += 1;
  const chips = speciesChips(byStatusAndText.map((p) => p.species));

  // A cena compara uma assinatura dos marcadores: recriar a lista a cada render não redesenha o mapa.
  const pins: MapPin[] | null = data
    ? visible.map((p) => ({
        id: p.id,
        latitude: p.latitude,
        longitude: p.longitude,
        status: p.fertilizationStatus,
        title: p.species,
        subtitle: `Núcleo ${nucleoName.get(p.nucleoId) ?? ''}`,
      }))
    : null;
  // Todos os núcleos: contorna os estados de todas as regiões que têm núcleo
  useMapScene({
    nucleoId: null,
    pins,
    areas: data?.areas,
    outline: data ? regionUfs(data.regions.filter((r) => r.nucleoIds.length)) : undefined,
    fitKey: `overview:${status}:${species}`,
  });

  if (!data) {
    return (
      <PanelColumn nucleo={null} view="mapa" label="Todos os núcleos">
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState />}
      </PanelColumn>
    );
  }

  const { totals } = data;
  const nucleos = data.nucleos.filter((n) => !term || normalize(n.name).includes(term));
  const resetLimit = () => setLimit(PAGE_SIZE);
  const active = counts.ADUBADA + counts.PROXIMA + counts.NAO_ADUBADA;
  const fertilizedShare = percentOf(counts.ADUBADA, active);

  // Título sobre o mapa: o que os filtros deixaram à vista
  const speciesLabel = species ? chips.find((c) => c.value === species)?.label : undefined;
  const headline = speciesLabel ?? (status === 'TODAS' ? 'Todas as plantas' : statusMeta[status as keyof StatusCounts].plural);
  const nucleosOnMap = new Set(visible.map((p) => p.nucleoId)).size;
  const plantios = data.areas.filter((a) => a.kind === 'plantio').length;

  return (
    <PanelColumn
      nucleo={null}
      view="mapa"
      label="Todos os núcleos"
      headline={{
        title: headline,
        facts: [
          plural(visible.length, 'planta no mapa', 'plantas no mapa'),
          plural(nucleosOnMap, 'núcleo', 'núcleos'),
          plural(plantios, 'plantio', 'plantios'),
        ],
      }}
    >
      <PanelHeader
        eyebrow="Todos os núcleos"
        title={`Olá, ${firstName(user?.name ?? '')}`}
        tag={<TagPill>{plural(totals.nucleos, 'núcleo', 'núcleos')}</TagPill>}
        actions={<RefreshButton onClick={reload} fetching={fetching} small />}
      />

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      <LandscapeHero>
        <span className="panel-figure">
          <strong>{formatNumber(totals.speciesCount)}</strong> {totals.speciesCount === 1 ? 'espécie' : 'espécies'}
        </span>
        <span className="hero-card-sub">{plural(totals.activePlants, 'planta ativa no mapa', 'plantas ativas no mapa')}</span>
      </LandscapeHero>

      <SearchField
        value={search}
        onChange={(v) => {
          setSearch(v);
          resetLimit();
        }}
        placeholder="Buscar espécie ou núcleo"
      />

      <FeatureCard
        id="adubamento"
        title="Adubamento"
        pill={`${plural(totals.fertilizationsLast30Days, 'adubação', 'adubações')} em 30 dias`}
        footer={{ to: `/estatisticas${query}`, label: 'Ver estatísticas' }}
      >
        <p className="feature-figure">
          <strong>{formatPercent(fertilizedShare)}</strong> adubadas
        </p>
        <StatusBar counts={counts} />
        <StatusFilter
          value={status}
          onChange={(v) => {
            setStatus(v);
            resetLimit();
          }}
          counts={counts}
        />
      </FeatureCard>

      {chips.length > 2 ? (
        <ChipFilter
          label="Filtrar por espécie"
          items={chips}
          value={species}
          onChange={(v) => {
            setSpecies(v);
            resetLimit();
          }}
        />
      ) : null}

      <PanelSection id="nucleos" title="Núcleos" count={nucleos.length}>
        {nucleos.length ? (
          <ul className="trail-list">
            {nucleos.map((n) => (
              <TrailCard key={n.id} to={`/nucleos/${n.id}${query}`}>
                <span className="trail-card-date">
                  {n.lastFertilizationAt ? `Último adubamento · ${formatShortDate(n.lastFertilizationAt)}` : 'Ainda sem adubamento'}
                </span>
                <span className="trail-card-top">
                  <span className="trail-card-title">{n.name}</span>
                  <span className="trail-pill">{formatPercent(percentOf(n.status.ADUBADA, n.activePlants))}</span>
                </span>
                <span className="trail-card-line">
                  <span className="route-dot" aria-hidden="true" />
                  <StatusBar counts={n.status} size="sm" />
                  <span className="route-dot is-end" aria-hidden="true" />
                </span>
                <span className="trail-card-foot">
                  {plural(n.activePlants, 'planta', 'plantas')} · {plural(n.speciesCount, 'espécie', 'espécies')}
                  <ChevronRight size={18} aria-hidden="true" />
                </span>
              </TrailCard>
            ))}
          </ul>
        ) : (
          <EmptyState>Nenhum núcleo com esse nome.</EmptyState>
        )}
      </PanelSection>

      <PanelSection id="plantas" title="Plantas" count={visible.length}>
        {visible.length ? (
          <ul className="trail-list">
            {visible.slice(0, limit).map((p) => (
              <TrailCard
                key={p.id}
                to={`/plantas/${p.id}`}
                onHover={(on) => controls.highlight(on ? p.id : null)}
                className="is-row"
              >
                <PlantThumb photoUrl={null} status={p.fertilizationStatus} size={42} />
                <span className="list-row-main">
                  <span className="list-row-title">{p.species}</span>
                  <span className="list-row-sub">Núcleo {nucleoName.get(p.nucleoId) ?? ''}</span>
                </span>
                <StatusPill status={p.fertilizationStatus} />
              </TrailCard>
            ))}
          </ul>
        ) : (
          <EmptyState>Nenhuma planta com esses filtros.</EmptyState>
        )}
        {visible.length > limit ? (
          <button type="button" className="link-button" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            Mostrar mais ({visible.length - limit})
          </button>
        ) : null}
      </PanelSection>
    </PanelColumn>
  );
}
