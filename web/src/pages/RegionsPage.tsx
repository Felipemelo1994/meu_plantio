import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { MapIcon, MapPinned, Pencil, Plus, Trash, Users } from '../lib/icons';
import { NucleoForm } from '../components/NucleoForm';
import { NucleoIcon } from '../components/icons';
import { LogoLoader } from '../components/LogoLoader';
import { Modal } from '../components/Modal';
import { PanelColumn, PanelHeader } from '../components/Panel';
import { StateShape } from '../components/StateShape';
import { EmptyState, ErrorState, IconCircle, LoadingState, RefreshButton } from '../components/ui';
import { api, ApiError, type MapArea, type RegionWithNucleos } from '../lib/api';
import { useMapScene } from '../lib/mapScene';
import { useAuth } from '../lib/auth';
import { STATES } from '../lib/brStates';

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
                      <StateShape ufs={r.ufs} size={58} />
                      <strong>{ordinal(r.number)}</strong>
                    </span>
                    <div className="region-title">
                      <h2 id={`region-${r.id}`}>
                        {r.label} <span>· {r.name}</span>
                      </h2>
                      <p>
                        {stateNames(r.ufs)} · {plural(r.nucleos.length, 'núcleo', 'núcleos')} ·{' '}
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
          taken={(data ?? []).filter((r) => r.id !== dialog.region?.id).map((r) => r.number)}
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
  taken: number[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const next = Math.max(1, ...taken.map((n) => n + 1));
  const [number, setNumber] = useState(String(region?.number ?? next));
  const [name, setName] = useState(region?.name ?? '');
  const [ufs, setUfs] = useState<string[]>(region?.ufs ?? ['AM']);
  const toggleUf = (uf: string) => setUfs((cur) => (cur.includes(uf) ? cur.filter((u) => u !== uf) : [...cur, uf]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = Number(number);
  const repeated = taken.includes(n);

  const submit = async () => {
    if (!Number.isInteger(n) || n < 1) return setError('Informe o número da região (1, 2, 3…)');
    if (repeated) return setError(`Já existe a ${n}ª Região`);
    if (name.trim().length < 2) return setError('Informe o nome da região');
    if (!ufs.length) return setError('Selecione pelo menos um estado');
    setBusy(true);
    setError('');
    try {
      const data = { number: n, name: name.trim(), ufs };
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
        <StateShape key={ufs.join()} ufs={ufs} size={92} />
        <div>
          <strong>{Number.isInteger(n) && n > 0 ? `${n}ª Região` : 'Região'}</strong>
          <span>{name.trim() || 'Nome da região'}</span>
          <small>{ufs.length ? stateNames(ufs) : 'Nenhum estado selecionado'}</small>
        </div>
      </div>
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
