import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { Close, MapIcon, MapPinned, Pencil, Plus, Search, Trash, Users } from '../lib/icons';
import { NucleoForm } from '../components/NucleoForm';
import { NucleoIcon } from '../components/icons';
import { LogoLoader } from '../components/LogoLoader';
import { Modal } from '../components/Modal';
import { PanelColumn, PanelHeader } from '../components/Panel';
import { PlaceShape, RegionShape } from '../components/PlaceShape';
import { StateShape } from '../components/StateShape';
import { EmptyState, ErrorState, IconCircle, LoadingState, RefreshButton } from '../components/ui';
import { api, ApiError, BRAZIL, type MapArea, type RegionWithNucleos } from '../lib/api';
import { useMapScene } from '../lib/mapScene';
import { useAuth } from '../lib/auth';
import { STATES } from '../lib/brStates';
import { coveredBy, continentName, findPlace, placeName, placeNames, searchCountries, sortPlaces, togglePlace } from '../lib/places';
import { CONTINENTS } from '../lib/world';

/** "Amazonas (AM), Roraima (RR)" */
const stateNames = (ufs: string[]) => ufs.map((uf) => `${STATES.find((s) => s.uf === uf)?.name ?? uf} (${uf})`).join(', ');
import { formatNumber, plural } from '../lib/format';
import { clearQueryCache, useQuery } from '../lib/useQuery';

type NucleoItem = RegionWithNucleos['nucleos'][number];

type Dialog =
  | { kind: 'region'; region?: RegionWithNucleos }
  | { kind: 'nucleo'; region: RegionWithNucleos; nucleo?: NucleoItem }
  | { kind: 'delete-region'; region: RegionWithNucleos }
  | { kind: 'delete-nucleo'; nucleo: NucleoItem }
  | null;

const ordinal = (n: number) => `${n}ª`;

/** Largura mínima para duas colunas de cartões (2 × 420px + espaço) */
const WIDE_MIN = 854;
const GAP = 14;

/** Coloca cada região, na ordem, na coluna mais curta: cartões de qualquer altura se encaixam sem buracos */
function packColumns(ids: string[], heights: Map<string, number>, count: number): string[][] {
  const cols: string[][] = Array.from({ length: count }, () => []);
  const tops = new Array<number>(count).fill(0);
  for (const id of ids) {
    let k = 0;
    for (let c = 1; c < count; c++) if (tops[c] < tops[k]) k = c;
    cols[k].push(id);
    tops[k] += (heights.get(id) ?? 0) + GAP;
  }
  return cols;
}

const sameLayout = (a: string[][], b: string[][]) =>
  a.length === b.length && a.every((col, c) => col.length === b[c].length && col.every((id, k) => id === b[c][k]));

/**
 * "Regiões e núcleos": o Coordenador Geral cria e edita regiões (ex.: 2ª Região = Amazonas) e núcleos em qualquer uma;
 * o Coordenador Regional cria e edita os núcleos da própria região.
 */
export function RegionsPage() {
  const { isGeneral } = useAuth();
  const { data, error, fetching, reload } = useQuery(() => api.regions(), 'regions');
  const [dialog, setDialog] = useState<Dialog>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  const [layout, setLayout] = useState<string[][]>([]);

  // Duas colunas quando a tela comporta; abaixo disso, uma coluna só
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWide(el.clientWidth >= WIDE_MIN);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A cada render, mede os cartões no DOM e reorganiza as colunas (só atualiza se a distribuição mudou)
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || !data) return;
    const heights = new Map<string, number>();
    el.querySelectorAll<HTMLElement>('[data-region-id]').forEach((s) => heights.set(s.dataset.regionId ?? '', s.offsetHeight));
    const next = packColumns(
      data.map((r) => r.id),
      heights,
      wide ? 2 : 1,
    );
    setLayout((prev) => (sameLayout(prev, next) ? prev : next));
  });

  const refresh = () => {
    // Núcleos e regiões aparecem em várias telas (seletor, estatísticas): recarrega tudo
    clearQueryCache();
    reload();
  };

  const totalNucleos = data?.reduce((s, r) => s + r.nucleos.length, 0) ?? 0;

  // O mapa de fundo mostra as áreas dos núcleos e dos plantios (os marcadores das plantas continuam os da tela anterior)
  const areas: MapArea[] | undefined = data?.flatMap((r) =>
    r.nucleos.flatMap((n) => [
      ...(n.area ? [{ id: n.id, kind: 'nucleo' as const, nucleoId: n.id, name: n.name, area: n.area }] : []),
      ...(n.plantios ?? []).map((p) => ({ id: p.id, kind: 'plantio' as const, nucleoId: n.id, name: p.name, area: p.area })),
    ]),
  );
  useMapScene({ pins: null, areas, fitKey: '' });

  const regions = data ?? [];
  const byId = new Map<string, RegionWithNucleos>(regions.map((r) => [r.id, r] as const));
  const order = new Map<string, number>(regions.map((r, i) => [r.id, i] as const));
  const placed = Array.from({ length: wide ? 2 : 1 }, (_, c) => (layout[c] ?? []).filter((id) => byId.has(id)));
  // Regiões que ainda não estão no layout (recém-carregadas) entram na primeira coluna até a próxima medição
  const placedIds = new Set(placed.flat());
  placed[0].push(...regions.map((r) => r.id).filter((id) => !placedIds.has(id)));

  return (
    <PanelColumn nucleo={null} view="mapa" wide label="Regiões e núcleos">
      <PanelHeader
        eyebrow={isGeneral ? 'Coordenação geral' : 'Sua região'}
        title="Regiões e núcleos"
        subtitle={data ? `${plural(data.length, 'região', 'regiões')} · ${plural(totalNucleos, 'núcleo', 'núcleos')}` : undefined}
        actions={
          <>
            <RefreshButton onClick={reload} fetching={fetching} small />
            {isGeneral ? (
              <button type="button" className="button-primary is-small" onClick={() => setDialog({ kind: 'region' })}>
                <Plus size={18} aria-hidden="true" />
                Nova região
              </button>
            ) : null}
          </>
        }
      />
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      {!data && !error ? <LoadingState /> : null}
      {data && !data.length ? <EmptyState>Nenhuma região cadastrada ainda. Crie a primeira em “Nova região”.</EmptyState> : null}

      <div className="region-list" ref={wrapRef}>
        {placed.map((ids, c) => (
          <div key={c} className="region-col">
            {ids.map((id) => {
              const r = byId.get(id)!;
              const i = order.get(id) ?? 0;
              return (
                <section
                  key={r.id}
                  className="card region-card"
                  style={{ '--i': i } as CSSProperties}
                  aria-labelledby={`region-${r.id}`}
                  data-region-id={r.id}
                >
                  <header className="region-head">
                    <span className="region-badge" aria-hidden="true">
                      <RegionShape region={r} size={58} context />
                      <strong>{ordinal(r.number)}</strong>
                    </span>
                    <div className="region-title">
                      <h2 id={`region-${r.id}`}>
                        {r.label} <span>· {r.name}</span>
                      </h2>
                      <p>
                        {r.ufs.length ? stateNames(r.ufs) : r.places.length ? placeNames(r.places) : r.country} ·{' '}
                        {plural(r.nucleos.length, 'núcleo', 'núcleos')} ·{' '}
                        {plural(
                          r.nucleos.reduce((s, n) => s + n.activePlants, 0),
                          'planta ativa',
                          'plantas ativas',
                        )}
                      </p>
                    </div>
                    <div className="region-actions">
                      <Link
                        to={`/estatisticas?regiao=${r.id}`}
                        className="icon-button"
                        title="Estatísticas da região"
                        aria-label={`Estatísticas da ${r.label}`}
                      >
                        <MapIcon size={17} />
                      </Link>
                      {isGeneral ? (
                        <>
                          <button
                            type="button"
                            className="icon-button"
                            title="Editar região"
                            aria-label={`Editar ${r.label}`}
                            onClick={() => setDialog({ kind: 'region', region: r })}
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            type="button"
                            className="icon-button is-danger"
                            title={r.nucleos.length ? 'Mova ou remova os núcleos antes' : 'Remover região'}
                            aria-label={`Remover ${r.label}`}
                            disabled={r.nucleos.length > 0}
                            onClick={() => setDialog({ kind: 'delete-region', region: r })}
                          >
                            <Trash size={17} />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </header>

                  {r.nucleos.length ? (
                    <ul className="nucleo-list">
                      {r.nucleos.map((n, j) => (
                        <li key={n.id} className="nucleo-row" style={{ '--j': j } as CSSProperties}>
                          <Link to={`/nucleos/${n.id}`} className="nucleo-main">
                            <IconCircle size={42}>
                              <NucleoIcon size={20} />
                            </IconCircle>
                            <span className="nucleo-text">
                              <strong>{n.name}</strong>
                              <small>
                                A cada {n.fertilizationPeriodMonths} meses · <Users size={12} aria-hidden="true" /> {formatNumber(n.users)} ·{' '}
                                {plural(n.activePlants, 'planta', 'plantas')} ·{' '}
                                {n.plantios?.length ? plural(n.plantios.length, 'plantio', 'plantios') : 'sem plantios'}
                                {n.area ? null : <em className="nucleo-warn">Sem área no mapa: edite para desenhar</em>}
                              </small>
                            </span>
                          </Link>
                          <button
                            type="button"
                            className="icon-button"
                            title="Editar núcleo"
                            aria-label={`Editar ${n.name}`}
                            onClick={() => setDialog({ kind: 'nucleo', region: r, nucleo: n })}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-button is-danger"
                            title={n.users || n.activePlants ? 'O núcleo ainda tem pessoas ou plantas' : 'Remover núcleo'}
                            aria-label={`Remover ${n.name}`}
                            disabled={n.users > 0 || n.activePlants > 0}
                            onClick={() => setDialog({ kind: 'delete-nucleo', nucleo: n })}
                          >
                            <Trash size={16} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="region-empty">Nenhum núcleo nesta região ainda.</p>
                  )}
                  <button type="button" className="add-row" onClick={() => setDialog({ kind: 'nucleo', region: r })}>
                    <Plus size={18} aria-hidden="true" />
                    Novo núcleo na {r.label}
                  </button>
                </section>
              );
            })}
          </div>
        ))}
      </div>

      {dialog?.kind === 'region' ? (
        <RegionForm
          region={dialog.region}
          taken={(data ?? []).filter((r) => r.id !== dialog.region?.id).map((r) => ({ country: r.country, number: r.number }))}
          onClose={() => setDialog(null)}
          onSaved={refresh}
        />
      ) : null}
      {dialog?.kind === 'nucleo' ? (
        <NucleoForm
          region={dialog.region}
          nucleo={dialog.nucleo}
          regions={data ?? []}
          canMove={isGeneral}
          onClose={() => setDialog(null)}
          onSaved={refresh}
        />
      ) : null}
      {dialog?.kind === 'delete-region' ? (
        <ConfirmDelete
          title={`Remover a ${dialog.region.label}?`}
          text={`A ${dialog.region.label} (${dialog.region.name}) será removida. Isso não pode ser desfeito.`}
          run={() => api.deleteRegion(dialog.region.id)}
          onClose={() => setDialog(null)}
          onDone={refresh}
        />
      ) : null}
      {dialog?.kind === 'delete-nucleo' ? (
        <ConfirmDelete
          title={`Remover o núcleo ${dialog.nucleo.name}?`}
          text="O núcleo está vazio (sem pessoas e sem plantas) e será removido. Isso não pode ser desfeito."
          run={() => api.deleteNucleo(dialog.nucleo.id)}
          onClose={() => setDialog(null)}
          onDone={refresh}
        />
      ) : null}
    </PanelColumn>
  );
}

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Algo deu errado. Tente novamente.');

function RegionForm({
  region,
  taken,
  onClose,
  onSaved,
}: {
  region?: RegionWithNucleos;
  /** Países e números das outras regiões (a numeração recomeça em cada país). */
  taken: { country: string; number: number }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [country, setCountry] = useState(region?.country ?? BRAZIL);
  const place = country.trim().toLowerCase() === BRAZIL.toLowerCase() ? BRAZIL : country.trim();
  const isBrazil = place === BRAZIL;
  const numbersIn = (c: string) => taken.filter((t) => t.country.toLowerCase() === c.toLowerCase()).map((t) => t.number);
  const nextIn = (c: string) => Math.max(1, ...numbersIn(c).map((x) => x + 1));
  const [number, setNumber] = useState(String(region?.number ?? nextIn(BRAZIL)));
  const [name, setName] = useState(region?.name ?? '');
  const [ufs, setUfs] = useState<string[]>(region?.ufs.length ? region.ufs : ['AM']);
  const toggleUf = (uf: string) => setUfs((cur) => (cur.includes(uf) ? cur.filter((u) => u !== uf) : [...cur, uf]));
  // Fora do Brasil: países e continentes (o país digitado já marca o lugar com o mesmo nome: "EUA", "Europa")
  const [places, setPlaces] = useState<string[]>(region?.places ?? []);
  const [autoPlace, setAutoPlace] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const results = searchCountries(query);
  const togglePlaceIn = (p: string) => setPlaces((cur) => togglePlace(cur, p));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = Number(number);
  const repeated = numbersIn(place).includes(n);
  const label = (x: number) => (isBrazil ? `${x}ª Região` : `${x}ª Região · ${place}`);
  const countries = [...new Set([BRAZIL, ...taken.map((t) => t.country)])];

  const changeCountry = (value: string) => {
    setCountry(value);
    // Região nova: o número sugerido acompanha o país escolhido
    if (!region) setNumber(String(nextIn(value.trim())));
    // Enquanto a pessoa não mexeu nos lugares, eles acompanham o país digitado
    if (!places.length || (autoPlace && places.length === 1 && places[0] === autoPlace)) {
      const found = findPlace(value);
      setPlaces(found ? [found] : []);
      setAutoPlace(found);
    }
  };

  const submit = async () => {
    if (place.length < 2) return setError('Informe o país (ou continente) da região');
    if (!Number.isInteger(n) || n < 1) return setError('Informe o número da região (1, 2, 3…)');
    if (repeated) return setError(`Já existe a ${label(n)}`);
    if (name.trim().length < 2) return setError('Informe o nome da região');
    if (isBrazil && !ufs.length) return setError('Selecione pelo menos um estado');
    if (!isBrazil && !places.length) return setError('Escolha pelo menos um país ou continente');
    setBusy(true);
    setError('');
    try {
      const data = { country: place, number: n, name: name.trim(), ufs: isBrazil ? ufs : [], places: isBrazil ? [] : places };
      if (region) await api.updateRegion(region.id, data);
      else await api.createRegion(data);
      onSaved();
      onClose();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={region ? `Editar ${region.label}` : 'Nova região'}
      icon={<MapPinned size={20} />}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="button-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="button-primary" disabled={busy}>
            {busy ? <LogoLoader size={20} color="currentColor" /> : null}
            {busy ? 'Salvando…' : region ? 'Salvar' : 'Criar região'}
          </button>
        </>
      }
    >
      <div className="region-preview" aria-hidden="true">
        {isBrazil ? <StateShape key={ufs.join()} ufs={ufs} size={92} /> : <PlaceShape key={places.join()} places={places} size={92} context />}
        <div>
          <strong>{Number.isInteger(n) && n > 0 ? label(n) : 'Região'}</strong>
          <span>{name.trim() || 'Nome da região'}</span>
          <small>
            {isBrazil ? (ufs.length ? stateNames(ufs) : 'Nenhum estado selecionado') : places.length ? placeNames(places) : 'Nenhum país escolhido'}
          </small>
        </div>
      </div>
      <label className="field">
        <span>País ou continente</span>
        <input required list="region-countries" value={country} onChange={(e) => changeCountry(e.target.value)} placeholder="Ex.: Brasil, EUA, Europa" />
        <datalist id="region-countries">
          {countries.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {isBrazil ? null : <small className="field-hint">A numeração recomeça em cada país ou continente.</small>}
      </label>
      <div className="form-row">
        <label className="field is-narrow">
          <span>Número</span>
          <input
            type="number"
            min={1}
            max={99}
            required
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            aria-invalid={repeated}
          />
        </label>
        <label className="field">
          <span>Nome</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Amazonas, Porto Velho" autoFocus />
        </label>
      </div>
      {isBrazil ? (
        <fieldset className="field uf-field">
          <legend>Estados da região (usados no mapa das estatísticas)</legend>
          <div className="uf-grid">
            {STATES.map((s) => (
              <button
                key={s.uf}
                type="button"
                className="uf-chip"
                aria-pressed={ufs.includes(s.uf)}
                title={s.name}
                onClick={() => toggleUf(s.uf)}
              >
                {s.uf}
              </button>
            ))}
          </div>
        </fieldset>
      ) : (
        <fieldset className="field place-field">
          <legend>Países e continentes da região</legend>
          <div className="place-chosen" aria-live="polite">
            {places.length ? (
              sortPlaces(places).map((p) => (
                <button key={p} type="button" className="place-chip" onClick={() => togglePlaceIn(p)} aria-label={`Tirar ${placeName(p)}`}>
                  {placeName(p)}
                  <Close size={13} aria-hidden="true" />
                </button>
              ))
            ) : (
              <p className="field-hint">Escolha um continente inteiro, países ou os dois (ex.: Europa e Austrália).</p>
            )}
          </div>
          <div className="uf-grid continent-grid">
            {CONTINENTS.map((c) => (
              <button
                key={c.key}
                type="button"
                className="uf-chip"
                aria-pressed={places.includes(c.key)}
                title={`${c.name} inteira`}
                onClick={() => togglePlaceIn(c.key)}
              >
                {c.name}
              </button>
            ))}
          </div>
          <label className="place-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Enter escolhe o primeiro país da busca (sem enviar o formulário)
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const first = results.find((c) => !coveredBy(places, c.code));
                if (first) {
                  togglePlaceIn(first.code);
                  setQuery('');
                }
              }}
              placeholder="Buscar país: Portugal, Japão, Holanda…"
              aria-label="Buscar país"
            />
          </label>
          {query.trim() ? (
            results.length ? (
              <ul className="place-results">
                {results.map((c) => {
                  const via = coveredBy(places, c.code);
                  return (
                    <li key={c.code}>
                      <button
                        type="button"
                        aria-pressed={places.includes(c.code) || !!via}
                        disabled={!!via}
                        onClick={() => togglePlaceIn(c.code)}
                      >
                        <PlaceShape places={[c.code]} size={28} />
                        <span>
                          {c.name}
                          <small>{via ? `Já entra com ${continentName(via)}` : continentName(c.continent)}</small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="field-hint">Nenhum país com esse nome.</p>
            )
          ) : null}
        </fieldset>
      )}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}

function ConfirmDelete({
  title,
  text,
  run,
  onClose,
  onDone,
}: {
  title: string;
  text: string;
  run: () => Promise<unknown>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      open
      title={title}
      icon={<Trash size={20} />}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="button-primary is-danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await run();
                onDone();
                onClose();
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <LogoLoader size={20} color="currentColor" /> : null}
            {busy ? 'Removendo…' : 'Remover'}
          </button>
        </>
      }
    >
      <p className="modal-text">{text}</p>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
