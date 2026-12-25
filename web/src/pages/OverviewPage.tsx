import { useMemo, useState } from 'react';
import { StatusBar } from '../components/charts/StatusBar';
import { NucleoIcon } from '../components/icons';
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
import { EmptyState, ErrorState, IconCircle, ListRow, LoadingState, PlantThumb, RefreshButton } from '../components/ui';
import { api, type StatusCounts } from '../lib/api';
import { useAuth } from '../lib/auth';
import { firstName, formatNumber, formatPercent, percentOf, plural } from '../lib/format';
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

  return (
    <PanelColumn nucleo={null} view="mapa" label="Todos os núcleos">
      <PanelHeader
        eyebrow={`Olá, ${firstName(user?.name ?? '')} · ${plural(totals.nucleos, 'núcleo', 'núcleos')}`}
        title={
          <span className="panel-figure">
            <strong>{formatNumber(totals.speciesCount)}</strong> {totals.speciesCount === 1 ? 'espécie' : 'espécies'}
          </span>
        }
        subtitle={plural(totals.activePlants, 'planta ativa no mapa', 'plantas ativas no mapa')}
        actions={<RefreshButton onClick={reload} fetching={fetching} small />}
      />

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      <SearchField
        value={search}
        onChange={(v) => {
          setSearch(v);
          resetLimit();
        }}
        placeholder="Buscar espécie ou núcleo"
      />

      <PanelSection id="adubamento" title="Adubamento" action={<SeeAll to={`/estatisticas${query}`}>Estatísticas</SeeAll>}>
        <StatusBar counts={counts} />
        <StatusFilter
          value={status}
          onChange={(v) => {
            setStatus(v);
            resetLimit();
          }}
          counts={counts}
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

      <PanelSection id="nucleos" title="Núcleos" count={nucleos.length}>
        {nucleos.length ? (
          <ul className="list">
            {nucleos.map((n) => (
              <ListRow
                key={n.id}
                to={`/nucleos/${n.id}${query}`}
                icon={
                  <IconCircle size={46}>
                    <NucleoIcon size={22} />
                  </IconCircle>
                }
                title={n.name}
                subtitle={`${plural(n.activePlants, 'planta', 'plantas')} · ${formatPercent(percentOf(n.status.ADUBADA, n.activePlants))} adubadas`}
                extra={<StatusBar counts={n.status} size="sm" />}
              />
            ))}
          </ul>
        ) : (
          <EmptyState>Nenhum núcleo com esse nome.</EmptyState>
        )}
      </PanelSection>

      <PanelSection id="plantas" title="Plantas" count={visible.length}>
        {visible.length ? (
          <ul className="list">
            {visible.slice(0, limit).map((p) => (
              <ListRow
                key={p.id}
                to={`/plantas/${p.id}`}
                onHover={(on) => controls.highlight(on ? p.id : null)}
                icon={<PlantThumb photoUrl={null} status={p.fertilizationStatus} size={46} />}
                title={p.species}
                subtitle={`${nucleoName.get(p.nucleoId) ?? ''} · ${statusMeta[p.fertilizationStatus].label}`}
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
      </PanelSection>
    </PanelColumn>
  );
}
