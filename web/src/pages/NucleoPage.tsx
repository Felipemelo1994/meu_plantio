import { useState } from 'react';
import { useParams } from 'react-router';
import { StatusBar } from '../components/charts/StatusBar';
import { FeatureCard, StatusPill, TagPill, TrailCard } from '../components/MapCards';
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
import { api, type PlantRow, type StatusCounts } from '../lib/api';
import { placeNames } from '../lib/places';
import { useAuth } from '../lib/auth';
import { dueText, formatPercent, percentOf, plural } from '../lib/format';
import { useMapControls, useMapScene, type MapPin } from '../lib/mapScene';
import { statusMeta } from '../lib/status';
import { usePeriod } from '../lib/usePeriod';
import { useQuery } from '../lib/useQuery';

const PAGE_SIZE = 40;

function matchesStatus(p: PlantRow, filter: StatusFilterValue) {
  if (filter === 'TODAS') return p.status === 'ATIVA';
  if (filter === 'FINALIZADA') return p.status === 'FINALIZADA';
  return p.fertilizationStatus === filter;
}

/** Um núcleo no mapa: situação do adubamento, filtros e a lista de plantas. */
export function NucleoPage() {
  const { id = '' } = useParams();
  const { isCoordinator } = useAuth();
  const [months] = usePeriod();
  const query = usePeriodQuery();
  const controls = useMapControls();
  const { data, error, fetching, reload } = useQuery(() => api.nucleoStats(id, months), `nucleo:${id}`, String(months));

  const [status, setStatus] = useState<StatusFilterValue>('TODAS');
  const [species, setSpecies] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const term = normalize(search);
  const plants = data?.plants ?? [];
  const matchesText = (p: PlantRow) =>
    !term || [p.species, p.planterName, p.monitor?.name ?? ''].some((s) => normalize(s).includes(term));
  const bySpeciesAndText = plants.filter((p) => (!species || normalize(p.species) === species) && matchesText(p));
  const byStatusAndText = plants.filter((p) => matchesStatus(p, status) && matchesText(p));
  const visible = bySpeciesAndText.filter((p) => matchesStatus(p, status));

  const counts: StatusCounts = { ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 };
  let finished = 0;
  for (const p of bySpeciesAndText) {
    if (p.fertilizationStatus) counts[p.fertilizationStatus] += 1;
    else finished += 1;
  }
  const chips = speciesChips(byStatusAndText.map((p) => p.species));

  const pins: MapPin[] | null = data
    ? visible
        .filter((p) => p.latitude != null && p.longitude != null)
        .map((p) => ({
          id: p.id,
          latitude: p.latitude!,
          longitude: p.longitude!,
          status: p.fertilizationStatus,
          title: p.species,
          subtitle: p.plantio ? `${p.plantio.name} · ${dueText(p)}` : dueText(p),
          photoUrl: p.photoUrl,
        }))
    : null;
  // Os estados da região do núcleo ficam com o contorno tracejado
  useMapScene({ nucleoId: id, pins, areas: data?.areas, outline: data?.nucleo.region.ufs, fitKey: `nucleo:${id}:${status}:${species}` });

  const back = isCoordinator ? { to: `/${query}`, label: 'Voltar para todos os núcleos' } : undefined;

  if (!data) {
    return (
      <PanelColumn nucleo={undefined} view="mapa" label="Núcleo">
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState />}
      </PanelColumn>
    );
  }

  const { nucleo, totals } = data;
  const resetLimit = () => setLimit(PAGE_SIZE);
  const located = pins?.length ?? 0;
  const active = counts.ADUBADA + counts.PROXIMA + counts.NAO_ADUBADA;

  // Título sobre o mapa: o núcleo e o que os filtros deixaram à vista
  const plantios = data.areas.filter((a) => a.kind === 'plantio').length;
  const filterLabel =
    (species ? chips.find((c) => c.value === species)?.label : undefined) ??
    (status === 'TODAS' ? null : status === 'FINALIZADA' ? 'Finalizadas' : statusMeta[status].plural);

  return (
    <PanelColumn
      nucleo={nucleo}
      view="mapa"
      label={`Núcleo ${nucleo.name}`}
      headline={{
        title: filterLabel ? `${nucleo.name} · ${filterLabel}` : nucleo.name,
        facts: [
          plural(located, 'planta no mapa', 'plantas no mapa'),
          plural(plantios, 'plantio', 'plantios'),
          nucleo.region.ufs.length
            ? `${nucleo.region.label} · ${nucleo.region.ufs.join(', ')}`
            : nucleo.region.places?.length
              ? `${nucleo.region.label} · ${placeNames(nucleo.region.places)}`
              : nucleo.region.label,
        ],
      }}
    >
      <PanelHeader
        back={back}
        eyebrow={`Núcleo · ${nucleo.region.label}`}
        title={nucleo.name}
        tag={<TagPill>A cada {plural(nucleo.fertilizationPeriodMonths, 'mês', 'meses')}</TagPill>}
        subtitle={`${plural(totals.activePlants, 'planta ativa', 'plantas ativas')} · ${plural(totals.speciesCount, 'espécie', 'espécies')}`}
        actions={<RefreshButton onClick={reload} fetching={fetching} small />}
      />

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      <SearchField
        value={search}
        onChange={(v) => {
          setSearch(v);
          resetLimit();
        }}
        placeholder="Buscar espécie, plantador ou monitor"
      />

      <FeatureCard
        id="adubamento"
        title="Adubamento"
        pill={`${plural(totals.fertilizationsInPeriod, 'adubação', 'adubações')} em ${months} meses`}
        footer={{ to: `/nucleos/${id}/estatisticas${query}`, label: 'Ver estatísticas' }}
      >
        <p className="feature-figure">
          <strong>{formatPercent(percentOf(counts.ADUBADA, active))}</strong> adubadas
        </p>
        <StatusBar counts={counts} />
        <StatusFilter
          value={status}
          onChange={(v) => {
            setStatus(v);
            resetLimit();
          }}
          counts={counts}
          finished={finished}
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
                <PlantThumb photoUrl={p.photoUrl} status={p.fertilizationStatus} size={42} />
                <span className="list-row-main">
                  <span className="list-row-title">{p.species}</span>
                  <span className="list-row-sub">{p.plantio ? `${p.plantio.name} · ${dueText(p)}` : dueText(p)}</span>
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
        {visible.length > located ? (
          <p className="panel-note">{plural(visible.length - located, 'planta sem localização não aparece', 'plantas sem localização não aparecem')} no mapa.</p>
        ) : null}
      </PanelSection>
    </PanelColumn>
  );
}
