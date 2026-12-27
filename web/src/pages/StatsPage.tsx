import { Fragment } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Camera, CheckCircle, Finished, MapPin as MapPinIcon } from '../lib/icons';
import { PlantingMapCard } from '../components/charts/PlantingMap';
import { CumulativeCard, CurvesCard, DashSection, DonutCard, RadialBarsCard, type RadialBar } from '../components/charts/DashCharts';
import { DataTable } from '../components/charts/ChartCard';
import { ArcGauge, CoverageRow, GaugeItem, GaugesCard, RankCard, TickDial, WaveGauge, type RankItem } from '../components/charts/AppCharts';
import { StatusBar, StatusKey } from '../components/charts/StatusBar';
import { FertilizerIcon, NucleoIcon, PlantIcon } from '../components/icons';
import { PanelColumn, PanelHeader, usePeriodQuery } from '../components/Panel';
import {
  Avatar,
  CardHeader,
  EmptyState,
  ErrorState,
  IconCircle,
  ListRow,
  LoadingState,
  Pills,
  RefreshButton,
  StatusIcon,
} from '../components/ui';
import { api, type PlantRow } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dueText, formatDate, formatNumber, formatPercent, formatTime, monthLong, monthTick, percentOf, plural } from '../lib/format';
import { statusMeta } from '../lib/status';
import { regionUfs, useMapControls, useMapScene, type MapPin } from '../lib/mapScene';
import { PERIOD_OPTIONS, usePeriod } from '../lib/usePeriod';
import { useQuery } from '../lib/useQuery';

/** Estatísticas de vários núcleos: todas as regiões (Coordenador Geral) ou a região do Coordenador Regional. */
export function OverviewStatsPage() {
  const [months, setMonths] = usePeriod();
  const query = usePeriodQuery();
  const navigate = useNavigate();
  const { isGeneral, user } = useAuth();
  // Filtro de região na URL (?regiao=<id>): o Coordenador Geral escolhe uma região ou todas
  const [params, setParams] = useSearchParams();
  const regionId = params.get('regiao') ?? '';
  const setRegion = (id: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (id) next.set('regiao', id);
        else next.delete('regiao');
        return next;
      },
      { replace: true },
    );
  const { data, error, fetching, reload } = useQuery(() => api.overview(months, regionId || null), 'overview', `${months}:${regionId}`);

  const nucleoName = new Map((data?.nucleos ?? []).map((n) => [n.id, n.name]));
  const pins: MapPin[] | null = data
    ? data.points.map((p) => ({
        id: p.id,
        latitude: p.latitude,
        longitude: p.longitude,
        status: p.fertilizationStatus,
        title: p.species,
        subtitle: `Núcleo ${nucleoName.get(p.nucleoId) ?? ''}`,
      }))
    : null;
  // Os estados da região escolhida (ou de todas as que têm núcleo) ficam com o contorno tracejado
  const outline = data ? regionUfs(data.region ? [data.region] : data.regions.filter((r) => r.nucleoIds.length)) : undefined;
  useMapScene({ nucleoId: null, pins, areas: data?.areas, outline, fitKey: 'overview:TODAS:' });

  if (!data) {
    return (
      <PanelColumn nucleo={null} view="estatisticas" wide label="Estatísticas">
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState />}
      </PanelColumn>
    );
  }
  const { totals, status } = data;
  const shownRegions = data.region ? [data.region] : data.regions.filter((r) => r.nucleoIds.length);
  const scopeName = data.region
    ? `${data.region.label} · ${data.region.name}`
    : isGeneral
      ? 'Todas as regiões'
      : `${user?.nucleo?.region.label ?? 'Sua região'} · ${user?.nucleo?.region.name ?? ''}`;
  // Núcleos agrupados por região (só mostra o título da região quando há mais de uma)
  const nucleoGroups = shownRegions
    .map((r) => ({ region: r, items: data.nucleos.filter((n) => n.regionId === r.id) }))
    .filter((g) => g.items.length);
  const showRegionTitles = nucleoGroups.length > 1;

  return (
    <PanelColumn nucleo={null} view="estatisticas" wide label={`Estatísticas · ${scopeName}`}>
      <PanelHeader
        eyebrow={scopeName}
        title="Estatísticas"
        subtitle={`Atualizado às ${formatTime(data.generatedAt)}`}
        actions={<RefreshButton onClick={reload} fetching={fetching} small />}
      />
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      {isGeneral && data.regions.length > 1 ? (
        <div className="region-filter">
          <Pills
            label="Região"
            options={[
              { value: '', label: 'Todas as regiões' },
              ...data.regions.map((r) => ({ value: r.id, label: `${r.label} · ${r.name}` })),
            ]}
            value={regionId}
            onChange={setRegion}
          />
        </div>
      ) : null}

      <div className="dash">
        <div className="dash-grid">
          {/* Os três medidores do app: ativas, adubações nos últimos 30 dias (por planta ativa) e % em dia */}
          <GaugesCard
            className="span-3"
            title="Resumo"
            note={`${plural(totals.nucleos, 'núcleo', 'núcleos')} · ${plural(totals.fertilizationsInPeriod, 'adubação', 'adubações')} nos últimos ${months} meses`}
          >
            <SummaryGauges
              active={totals.activePlants}
              total={totals.activePlants + totals.finishedPlants}
              middle={{
                label: 'Em 30 dias',
                value: totals.fertilizationsLast30Days,
                fraction: totals.activePlants ? totals.fertilizationsLast30Days / totals.activePlants : 0,
              }}
              upToDate={percentOf(status.ADUBADA, totals.activePlants)}
            />
          </GaugesCard>
          <DonutCard
            className="span-3"
            counts={status}
            note={`${data.region ? data.region.label : isGeneral ? 'Todas as regiões' : 'Sua região'} · ${plural(totals.activePlants, 'planta ativa', 'plantas ativas')}`}
          />

          <MonthlyRadial monthly={data.monthly} months={months} last30={totals.fertilizationsLast30Days} dimmed={fetching} />
          <section className="card span-3" aria-labelledby="nucleos-title">
            <div className="card-header">
              <h2 id="nucleos-title">Núcleos</h2>
              <StatusKey />
            </div>
            {!data.nucleos.length ? <EmptyState>Nenhum núcleo nesta região ainda. Crie em “Regiões”.</EmptyState> : null}
            <ul className="list">
              {nucleoGroups.map((g) => (
                <Fragment key={g.region.id}>
                  {showRegionTitles ? (
                    <li className="list-group-title">
                      {g.region.label} · {g.region.name}
                    </li>
                  ) : null}
                  {g.items.map((n) => (
                    <ListRow
                      key={n.id}
                      to={`/nucleos/${n.id}/estatisticas${query}`}
                      icon={
                        <IconCircle size={46}>
                          <NucleoIcon size={22} />
                        </IconCircle>
                      }
                      title={n.name}
                      subtitle={`${plural(n.activePlants, 'planta', 'plantas')} · ${plural(n.speciesCount, 'espécie', 'espécies')} · adubar a cada ${n.fertilizationPeriodMonths} meses`}
                      extra={<StatusBar counts={n.status} size="sm" />}
                      trailing={<span className="trailing-figure">{formatPercent(percentOf(n.status.ADUBADA, n.activePlants))}</span>}
                      trailingSub={n.lastFertilizationAt ? `adubadas · última ${formatDate(n.lastFertilizationAt)}` : 'adubadas'}
                    />
                  ))}
                </Fragment>
              ))}
            </ul>
          </section>

          <PlantingMapCard
            className="span-6"
            plants={data.points}
            ufs={regionUfs(shownRegions)}
            title={shownRegions.length === 1 ? `Plantio na ${shownRegions[0].label}` : 'Plantio por região'}
            place={shownRegions.length === 1 ? shownRegions[0].name : 'Plantio'}
            subtitle={`Áreas de mariri e chacrona nos ${plural(totals.nucleos, 'núcleo', 'núcleos')}`}
            onSelect={(pid) => navigate(`/plantas/${pid}`)}
          />

          <ActivityHeader months={months} onChange={setMonths} />
          <CurvesCard className="span-3" monthly={data.monthly} months={months} dimmed={fetching} />
          <CumulativeCard
            className="span-3"
            monthly={data.monthly}
            total={totals.activePlants + totals.finishedPlants}
            months={months}
            dimmed={fetching}
          />
        </div>
      </div>
    </PanelColumn>
  );
}

/** Ativas (tracinhos), o medidor do meio (onda) e % em dia (arco), como no app. */
function SummaryGauges({
  active,
  total,
  middle,
  upToDate,
}: {
  active: number;
  total: number;
  middle: { label: string; value: number; fraction: number };
  upToDate: number;
}) {
  return (
    <>
      <GaugeItem icon={<PlantIcon size={16} />} label="Ativas">
        <TickDial value={formatNumber(active)} fraction={total ? active / total : 0} />
      </GaugeItem>
      <GaugeItem icon={<FertilizerIcon size={16} />} label={middle.label}>
        <WaveGauge value={formatNumber(middle.value)} fraction={middle.fraction} />
      </GaugeItem>
      <GaugeItem icon={<CheckCircle size={16} aria-hidden="true" />} label="Em dia">
        <ArcGauge value={String(Math.round(upToDate))} unit="%" fraction={upToDate / 100} />
      </GaugeItem>
    </>
  );
}

/** Conta por nome (ignorando maiúsculas e espaços), do maior para o menor. */
function tally<T>(items: T[], key: (t: T) => string | null | undefined) {
  const m = new Map<string, { name: string; count: number }>();
  for (const it of items) {
    const name = key(it)?.trim();
    if (!name) continue;
    const k = name.toLowerCase();
    const cur = m.get(k);
    if (cur) cur.count++;
    else m.set(k, { name, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

const leaf = (
  <span className="rank-leaf">
    <PlantIcon size={18} />
  </span>
);

/** Urgência para "Precisam de atenção": nunca adubada e mais atrasada primeiro. */
function urgency(p: PlantRow) {
  return p.nextFertilizationAt ? new Date(p.nextFertilizationAt).getTime() : -Infinity;
}

/** Estatísticas de um núcleo: o acompanhamento do plantio. */
export function NucleoStatsPage() {
  const { id = '' } = useParams();
  const { isCoordinator } = useAuth();
  const [months, setMonths] = usePeriod();
  const query = usePeriodQuery();
  const controls = useMapControls();
  const navigate = useNavigate();
  const { data, error, fetching, reload } = useQuery(() => api.nucleoStats(id, months), `nucleo:${id}`, String(months));

  const pins: MapPin[] | null = data
    ? data.plants
        .filter((p) => p.status === 'ATIVA' && p.latitude != null && p.longitude != null)
        .map((p) => ({
          id: p.id,
          latitude: p.latitude!,
          longitude: p.longitude!,
          status: p.fertilizationStatus,
          title: p.species,
          subtitle: dueText(p),
          photoUrl: p.photoUrl,
        }))
    : null;
  useMapScene({ nucleoId: id, pins, areas: data?.areas, outline: data?.nucleo.region.ufs, fitKey: `nucleo:${id}:TODAS:` });

  if (!data) {
    return (
      <PanelColumn nucleo={undefined} view="estatisticas" wide label="Estatísticas do núcleo">
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState />}
      </PanelColumn>
    );
  }

  const { nucleo, totals, status } = data;
  const attention = data.plants
    .filter((p) => p.fertilizationStatus === 'NAO_ADUBADA' || p.fertilizationStatus === 'PROXIMA')
    .sort((a, b) => urgency(a) - urgency(b));
  const active = data.plants.filter((p) => p.status === 'ATIVA');
  const everFertilized = active.filter((p) => p.fertilizationsCount > 0).length;
  const speciesItems: RankItem[] = data.species.slice(0, 5).map((s) => ({
    key: s.name,
    name: s.name,
    count: s.count,
    value: plural(s.count, 'planta', 'plantas'),
    image: leaf,
  }));
  const fertilizerItems: RankItem[] = data.fertilizerTypes.slice(0, 5).map((f) => ({
    key: f.type,
    name: f.type,
    count: f.count,
    value: plural(f.count, 'adubação', 'adubações'),
    image: (
      <span className="rank-leaf is-fertilizer">
        <FertilizerIcon size={18} />
      </span>
    ),
  }));
  const planterItems: RankItem[] = tally(data.plants, (p) => p.planterName)
    .slice(0, 5)
    .map((p) => ({
      key: p.name,
      name: p.name,
      count: p.count,
      value: plural(p.count, 'planta', 'plantas'),
      image: <Avatar name={p.name} size={38} />,
    }));

  return (
    <PanelColumn nucleo={nucleo} view="estatisticas" wide label={`Estatísticas do núcleo ${nucleo.name}`}>
      <PanelHeader
        back={isCoordinator ? { to: `/estatisticas${query}`, label: 'Voltar para a visão geral' } : undefined}
        eyebrow={`${nucleo.region.label} · ${nucleo.region.name} · adubar a cada ${nucleo.fertilizationPeriodMonths} meses`}
        title={nucleo.name}
        subtitle={`Atualizado às ${formatTime(data.generatedAt)}`}
        actions={<RefreshButton onClick={reload} fetching={fetching} small />}
      />
      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      <div className="dash">
        <div className="dash-grid">
          <GaugesCard
            className="span-3"
            title="Resumo"
            note={`${plural(totals.fertilizationsInPeriod, 'adubação', 'adubações')} e ${plural(totals.plantedInPeriod, 'plantio', 'plantios')} nos últimos ${months} meses`}
          >
            <SummaryGauges
              active={totals.activePlants}
              total={totals.activePlants + totals.finishedPlants}
              middle={{
                label: 'Já adubadas',
                value: everFertilized,
                fraction: totals.activePlants ? everFertilized / totals.activePlants : 0,
              }}
              upToDate={percentOf(status.ADUBADA, totals.activePlants)}
            />
          </GaugesCard>
          <DonutCard className="span-3" counts={status} />

          <CycleRadial
            plants={active}
            now={data.generatedAt}
            periodMonths={nucleo.fertilizationPeriodMonths}
            onOpen={(pid) => navigate(`/plantas/${pid}`)}
          />
          <section className="card span-3" aria-labelledby="atencao-title">
            <CardHeader title="Precisam de atenção" id="atencao-title" />
            {attention.length ? (
              <ul className="list">
                {attention.slice(0, 5).map((p) => (
                  <ListRow
                    key={p.id}
                    to={`/plantas/${p.id}`}
                    onHover={(on) => controls.highlight(on ? p.id : null)}
                    icon={
                      <IconCircle tone={p.fertilizationStatus === 'PROXIMA' ? 'var(--status-warning)' : 'var(--status-critical)'} size={44}>
                        <StatusIcon status={p.fertilizationStatus!} size={20} />
                      </IconCircle>
                    }
                    title={p.species}
                    subtitle={dueText(p)}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState>Todas as plantas estão com o adubo em dia.</EmptyState>
            )}
            {attention.length > 5 ? (
              <p className="card-foot">
                + {plural(attention.length - 5, 'outra planta', 'outras plantas')} na lista do mapa (filtros Próximas e Não adubadas).
              </p>
            ) : null}
          </section>

          <PlantingMapCard
            className="span-6"
            plants={active.filter((p) => p.latitude != null && p.longitude != null) as MapPlantRow[]}
            ufs={nucleo.region.ufs}
            title={`Plantio na ${nucleo.region.label}`}
            place={nucleo.name}
            subtitle={`Áreas de mariri e chacrona do núcleo ${nucleo.name}`}
            onSelect={(pid) => navigate(`/plantas/${pid}`)}
          />

          <ActivityHeader months={months} onChange={setMonths} />
          <CurvesCard className="span-3" monthly={data.monthly} months={months} dimmed={fetching} />
          <CumulativeCard
            className="span-3"
            monthly={data.monthly}
            total={totals.activePlants + totals.finishedPlants}
            months={months}
            dimmed={fetching}
          />

          <RankCard
            className="span-2"
            title="Espécies"
            subtitle={plural(totals.speciesCount, 'espécie', 'espécies')}
            column="Plantas"
            items={speciesItems}
            empty="Nenhuma planta ativa."
          />
          <RankCard
            className="span-2"
            title="Tipos de adubo"
            subtitle={`Últimos ${months} meses`}
            column="Adubações"
            items={fertilizerItems}
            color="var(--series-fertilized)"
            empty="Nenhuma adubação no período."
            dimmed={fetching}
          />
          <RankCard
            className="span-2"
            title="Quem mais plantou"
            subtitle="Todas as plantas do núcleo"
            column="Plantas"
            items={planterItems}
            empty="Nenhuma planta cadastrada."
          />

          <section className="card span-6" aria-labelledby="cadastro-title">
            <CardHeader title="Cadastro das plantas" id="cadastro-title" />
            <div className="coverage-list is-row">
              <CoverageRow
                icon={<MapPinIcon size={18} aria-hidden="true" />}
                color="var(--status-critical)"
                label="Com local no mapa"
                value={active.filter((p) => p.latitude != null && p.longitude != null).length}
                total={active.length}
              />
              <CoverageRow
                icon={<Camera size={18} aria-hidden="true" />}
                color="var(--sage)"
                label="Com foto"
                value={active.filter((p) => p.photoUrl).length}
                total={active.length}
              />
              <CoverageRow
                icon={<Finished size={18} aria-hidden="true" />}
                color="var(--status-warning)"
                label={
                  data.finishReasons.length
                    ? `Finalizadas: ${data.finishReasons.map((r) => `${r.reason} (${r.count})`).join(' · ')}`
                    : 'Finalizadas'
                }
                value={totals.finishedPlants}
                total={totals.activePlants + totals.finishedPlants}
              />
            </div>
          </section>
        </div>
      </div>
    </PanelColumn>
  );
}

type MapPlantRow = PlantRow & { latitude: number; longitude: number };

/** Cabeçalho "Atividade" com o filtro de período, ocupando a linha inteira da grade. */
function ActivityHeader({ months, onChange }: { months: number; onChange: (m: number) => void }) {
  return (
    <DashSection id="atividade" title="Atividade">
      <Pills label="Período" options={PERIOD_OPTIONS} value={months} onChange={onChange} />
    </DashSection>
  );
}

const DAY = 86_400_000;

/** Quanto do ciclo de adubação já passou (0–1): nunca adubada ou atrasada fica cheia. */
function cycleFraction(p: PlantRow, now: number) {
  if (!p.nextFertilizationAt) return 1;
  const next = new Date(p.nextFertilizationAt).getTime();
  const base = new Date(p.lastFertilizationAt ?? p.plantedAt).getTime();
  if (now >= next) return 1;
  return next > base ? Math.min(Math.max((now - base) / (next - base), 0), 1) : 1;
}

/** Ciclo de adubação: uma barra por planta ativa, do quanto o ciclo já andou (vermelho = passou do prazo). */
function CycleRadial({
  plants,
  now: nowIso,
  periodMonths,
  onOpen,
}: {
  plants: PlantRow[];
  now: string;
  periodMonths: number;
  onOpen: (id: string) => void;
}) {
  const now = new Date(nowIso).getTime();
  const rows = plants
    .map((p) => ({ p, f: p.fertilizationStatus === 'NAO_ADUBADA' ? 1 : cycleFraction(p, now) }))
    .sort((a, b) => b.f - a.f || a.p.species.localeCompare(b.p.species));
  const bars: RadialBar[] = rows.map(({ p, f }) => ({
    key: p.id,
    fraction: f,
    color: statusMeta[p.fertilizationStatus ?? 'NAO_ADUBADA'].color,
    label: p.species,
    sub: dueText(p),
    onClick: () => onOpen(p.id),
  }));
  const upToDate = plants.filter((p) => p.fertilizationStatus === 'ADUBADA').length;
  const overdue = plants.filter((p) => p.fertilizationStatus === 'NAO_ADUBADA');
  const neverFertilized = overdue.filter((p) => !p.lastFertilizationAt).length;
  const upcoming = plants
    .filter((p) => p.fertilizationStatus !== 'NAO_ADUBADA' && p.nextFertilizationAt)
    .sort((a, b) => new Date(a.nextFertilizationAt!).getTime() - new Date(b.nextFertilizationAt!).getTime())[0];
  const daysTo = upcoming ? Math.max(0, Math.ceil((new Date(upcoming.nextFertilizationAt!).getTime() - now) / DAY)) : null;
  return (
    <RadialBarsCard
      className="span-3"
      title="Ciclo de adubação"
      subtitle="Quanto do prazo de cada planta já passou"
      bars={bars}
      center={{
        label: 'Em dia',
        value: percentOf(upToDate, plants.length),
        format: formatPercent,
        sub: plural(upToDate, 'planta', 'plantas'),
      }}
      left={[
        {
          label: 'Atrasadas',
          value: formatNumber(overdue.length),
          sub: plural(neverFertilized, 'nunca adubada', 'nunca adubadas'),
          tone: 'var(--status-critical)',
        },
        { label: 'Ciclo', value: `${periodMonths}m`, sub: 'entre adubações' },
      ]}
      right={[
        {
          label: 'Próxima',
          value: daysTo == null ? '—' : `${daysTo}d`,
          sub: upcoming ? upcoming.species : 'nenhuma prevista',
          tone: 'var(--status-warning)',
        },
        { label: 'Plantas', value: formatNumber(plants.length), sub: 'ativas' },
      ]}
      legend={<RadialKey />}
      table={
        <DataTable
          columns={[{ label: 'Planta' }, { label: 'Situação' }, { label: 'Ciclo', numeric: true }]}
          rows={rows.map(({ p, f }) => [p.species, dueText(p), `${Math.round(f * 100)}%`])}
        />
      }
    />
  );
}

function RadialKey() {
  return (
    <ul className="radial-key">
      {(['ADUBADA', 'PROXIMA', 'NAO_ADUBADA'] as const).map((k) => (
        <li key={k}>
          <StatusIcon status={k} size={14} />
          {statusMeta[k].plural}
        </li>
      ))}
    </ul>
  );
}

/** Adubações de cada mês em barras radiais (todos os núcleos). */
function MonthlyRadial({
  monthly,
  months,
  last30,
  dimmed,
}: {
  monthly: { month: string; fertilizations: number; planted: number }[];
  months: number;
  last30: number;
  dimmed?: boolean;
}) {
  const max = Math.max(1, ...monthly.map((m) => m.fertilizations));
  const total = monthly.reduce((s, m) => s + m.fertilizations, 0);
  const best = monthly.reduce((a, m) => (m.fertilizations > (a?.fertilizations ?? -1) ? m : a), monthly[0]);
  const last = monthly[monthly.length - 1];
  const bars: RadialBar[] = monthly.map((m) => ({
    key: m.month,
    fraction: m.fertilizations / max,
    color: 'var(--series-fertilized)',
    label: monthLong(m.month),
    sub: plural(m.fertilizations, 'adubação', 'adubações'),
  }));
  return (
    <RadialBarsCard
      className="span-3"
      title="Adubações por mês"
      subtitle={`Últimos ${months} meses, do topo no sentido horário`}
      dimmed={dimmed}
      bars={bars}
      center={{ label: 'No período', value: total, sub: 'adubações' }}
      left={[
        {
          label: 'Média',
          value: (total / Math.max(monthly.length, 1)).toLocaleString('pt-BR', { maximumFractionDigits: 1 }),
          sub: 'por mês',
        },
        { label: 'Melhor mês', value: formatNumber(best?.fertilizations ?? 0), sub: best ? monthTick(best.month, true) : '—' },
      ]}
      right={[
        {
          label: 'Este mês',
          value: formatNumber(last?.fertilizations ?? 0),
          sub: last ? monthTick(last.month, true) : '—',
          tone: 'var(--series-fertilized)',
        },
        { label: '30 dias', value: formatNumber(last30), sub: 'adubações' },
      ]}
      table={
        <DataTable
          columns={[{ label: 'Mês' }, { label: 'Adubações', numeric: true }]}
          rows={monthly.map((m) => [monthLong(m.month), formatNumber(m.fertilizations)])}
        />
      }
    />
  );
}
