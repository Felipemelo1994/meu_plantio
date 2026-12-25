import { useState } from 'react';
import { useParams } from 'react-router';
import { StatusBar } from '../components/charts/StatusBar';
import {
  ChipFilter,
  PanelColumn,
  PanelHeader,
  PanelSection,
  SearchField,
  SeeAll,
  StatusFilter,
  normalize,
  speciesChips,
  usePeriodQuery,
  type StatusFilterValue,
} from '../components/Panel';
import { EmptyState, ErrorState, ListRow, LoadingState, PlantThumb, RefreshButton } from '../components/ui';
import { api, type PlantRow, type StatusCounts } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dueText, plural } from '../lib/format';
import { useMapControls, useMapScene, type MapPin } from '../lib/mapScene';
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

  return (
    <PanelColumn nucleo={nucleo} view="mapa" label={`Núcleo ${nucleo.name}`}>
      <PanelHeader
        back={back}
        eyebrow={`Núcleo · adubar a cada ${nucleo.fertilizationPeriodMonths} meses`}
        title={nucleo.name}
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

      <PanelSection
        id="adubamento"
        title="Adubamento"
        action={<SeeAll to={`/nucleos/${id}/estatisticas${query}`}>Estatísticas</SeeAll>}
      >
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
      </PanelSection>

      <PanelSection id="plantas" title="Plantas" count={visible.length}>
        {visible.length ? (
          <ul className="list">
            {visible.slice(0, limit).map((p) => (
              <ListRow
                key={p.id}
                to={`/plantas/${p.id}`}
                onHover={(on) => controls.highlight(on ? p.id : null)}
                icon={<PlantThumb photoUrl={p.photoUrl} status={p.fertilizationStatus} size={46} badge={p.photoUrl != null} />}
                title={p.species}
                subtitle={dueText(p)}
              />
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
