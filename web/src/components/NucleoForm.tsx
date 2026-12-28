import { useRef, useState } from 'react';
import { Pencil, Plus, Trash } from '../lib/icons';
import { api, ApiError, type NucleoInput, type RegionWithNucleos } from '../lib/api';
import { regionBounds } from '../lib/brStates';
import { placesBounds } from '../lib/places';
import { plural } from '../lib/format';
import { formatArea, placementIn, ringArea, selfIntersects, type Ring } from '../lib/geo';
import { AreaEditor, type AreaContext, type DraftArea } from './AreaEditor';
import { NucleoIcon } from './icons';
import { LogoLoader } from './LogoLoader';
import { Modal } from './Modal';
import { Pills } from './ui';

type NucleoItem = RegionWithNucleos['nucleos'][number];

const PERIODS = [3, 4, 5, 6].map((m) => ({ value: m, label: `${m} meses` }));
const NUCLEO_KEY = 'nucleo';

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Algo deu errado. Tente novamente.');

let sequence = 0;
const newKey = () => `novo-${Date.now().toString(36)}-${sequence++}`;

const nucleoArea = (polygon: Ring): DraftArea => ({
  key: NUCLEO_KEY,
  kind: 'nucleo',
  name: 'Área do núcleo',
  polygon,
  closed: polygon.length >= 3,
});

/** "Plantio 1", "Plantio 2"… o próximo número livre. */
function nextPlantioName(areas: DraftArea[]) {
  const taken = new Set(areas.map((a) => a.name.trim().toLocaleLowerCase('pt-BR')));
  let n = areas.filter((a) => a.kind === 'plantio').length + 1;
  while (taken.has(`plantio ${n}`)) n++;
  return `Plantio ${n}`;
}

const labelOf = (a: DraftArea) => (a.kind === 'nucleo' ? 'do núcleo' : `de “${a.name.trim() || 'plantio'}”`);

/** O que impede salvar (e a área a mostrar no mapa), ou null. As regras de contorno são as mesmas da API. */
function problemOf(areas: DraftArea[], areaRequired: boolean): { text: string; key?: string } | null {
  const nucleo = areas.find((a) => a.kind === 'nucleo');
  if (nucleo && !nucleo.closed) {
    if (nucleo.polygon.length) return { text: 'Termine de desenhar a área do núcleo: feche o contorno no primeiro ponto ou em “Concluir”.', key: nucleo.key };
    if (areaRequired) return { text: 'Desenhe a área do núcleo no mapa.', key: nucleo.key };
  }
  for (const a of areas) {
    if (a.kind === 'plantio' && a.name.trim().length < 2) return { text: 'Dê um nome para cada plantio (pelo menos 2 letras).', key: a.key };
    if (a.kind === 'plantio' && !a.closed) {
      return a.polygon.length
        ? { text: `Termine de desenhar “${a.name.trim()}”: feche o contorno no primeiro ponto ou em “Concluir”.`, key: a.key }
        : { text: `Desenhe “${a.name.trim()}” no mapa ou remova esse plantio.`, key: a.key };
    }
    if (a.closed && selfIntersects(a.polygon)) return { text: `O contorno da área ${labelOf(a)} cruza a si mesmo.`, key: a.key };
    if (a.closed && ringArea(a.polygon) < 1) return { text: `A área ${labelOf(a)} está vazia (os pontos estão em linha).`, key: a.key };
  }
  const seen = new Set<string>();
  for (const a of areas.filter((x) => x.kind === 'plantio')) {
    const id = a.name.trim().toLocaleLowerCase('pt-BR');
    if (seen.has(id)) return { text: `Dois plantios se chamam “${a.name.trim()}”.`, key: a.key };
    seen.add(id);
  }
  return null;
}

/**
 * Criar ou editar um núcleo: nome, região, período de adubamento e, no mapa ao lado, a área do núcleo (obrigatória
 * ao criar) e os plantios, que em geral ficam dentro dela mas podem ficar fora. Cada planta entra no plantio onde
 * foi marcada (a API calcula).
 */
export function NucleoForm({
  region,
  nucleo,
  regions,
  canMove,
  onClose,
  onSaved,
}: {
  region: RegionWithNucleos;
  nucleo?: NucleoItem;
  regions: RegionWithNucleos[];
  canMove: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const hadArea = !!nucleo?.area;
  const [name, setName] = useState(nucleo?.name ?? '');
  const [regionId, setRegionId] = useState(region.id);
  const [period, setPeriod] = useState(nucleo?.fertilizationPeriodMonths ?? 3);
  const [areas, setAreas] = useState<DraftArea[]>(() => [
    nucleoArea(nucleo?.area ?? []),
    ...(nucleo?.plantios ?? []).map(
      (p): DraftArea => ({ key: p.id, id: p.id, kind: 'plantio', name: p.name, polygon: p.area, closed: true, activePlants: p.activePlants }),
    ),
  ]);
  // Núcleo novo (ou antigo, sem área) já abre desenhando a área do núcleo
  const [activeKey, setActiveKey] = useState<string | null>(hadArea ? null : NUCLEO_KEY);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Em telas estreitas o mapa fica acima da lista: ao escolher uma área para desenhar, rola até ele
  const mapRef = useRef<HTMLDivElement>(null);
  const showMap = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => mapRef.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }));
  };
  const pick = (key: string) => {
    setActiveKey(key);
    showMap();
  };

  const touch = () => {
    setDirty(true);
    setError('');
  };
  const update = (key: string, patch: Partial<DraftArea>) => {
    setAreas((list) => list.map((a) => (a.key === key ? { ...a, ...patch } : a)));
    touch();
  };
  const addPlantio = () => {
    const area: DraftArea = { key: newKey(), kind: 'plantio', name: nextPlantioName(areas), polygon: [], closed: false };
    setAreas([...areas, area]);
    pick(area.key);
    touch();
  };
  const removePlantio = (key: string) => {
    setAreas((list) => list.filter((a) => a.key !== key));
    if (activeKey === key) setActiveKey(null);
    touch();
  };
  const redraw = (key: string) => {
    update(key, { polygon: [], closed: false });
    pick(key);
  };

  const requestClose = () => {
    if (dirty && !window.confirm('Descartar as alterações deste núcleo?')) return;
    onClose();
  };

  const submit = async () => {
    if (name.trim().length < 2) return setError('Informe o nome do núcleo.');
    // A área do núcleo é obrigatória ao criar; ao editar, só se ele já tinha (redesenhar não pode apagar a antiga)
    const problem = problemOf(areas, !nucleo || hadArea);
    if (problem) {
      setError(problem.text);
      if (problem.key) setActiveKey(problem.key);
      return;
    }
    const own = areas.find((a) => a.kind === 'nucleo');
    setBusy(true);
    setError('');
    try {
      const data: NucleoInput = {
        name: name.trim(),
        regionId,
        fertilizationPeriodMonths: period,
        ...(own?.closed ? { area: own.polygon } : {}),
        plantios: areas
          .filter((a) => a.kind === 'plantio')
          .map((a) => ({ ...(a.id ? { id: a.id } : {}), name: a.name.trim(), area: a.polygon })),
      };
      if (nucleo) await api.updateNucleo(nucleo.id, data);
      else await api.createNucleo(data);
      onSaved();
      onClose();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const own = areas.find((a) => a.kind === 'nucleo');
  const ownRing = own?.closed && !selfIntersects(own.polygon) ? own.polygon : null;
  const plantios = areas.filter((a) => a.kind === 'plantio');
  const currentRegion = regions.find((r) => r.id === regionId) ?? region;
  // Referências no mapa: as áreas dos outros núcleos da região
  const neighbours: AreaContext[] = currentRegion.nucleos
    .filter((n) => n.id !== nucleo?.id && n.area)
    .map((n) => ({ id: n.id, kind: 'nucleo', name: n.name, area: n.area! }));

  return (
    <Modal
      open
      wide
      title={nucleo ? `Editar ${nucleo.name}` : 'Novo núcleo'}
      icon={<NucleoIcon size={20} />}
      onClose={requestClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="button-secondary" onClick={requestClose}>
            Cancelar
          </button>
          <button type="submit" className="button-primary" disabled={busy}>
            {busy ? <LogoLoader size={20} color="currentColor" /> : null}
            {busy ? 'Salvando…' : nucleo ? 'Salvar' : 'Criar núcleo'}
          </button>
        </>
      }
    >
      <div className="nucleo-editor">
        <div className="nucleo-editor-side">
          <label className="field">
            <span>Nome do núcleo</span>
            <input
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                touch();
              }}
              placeholder="Ex.: Jardim do Norte"
              autoFocus
            />
          </label>
          <label className="field">
            <span>Região</span>
            <select
              value={regionId}
              onChange={(e) => {
                setRegionId(e.target.value);
                touch();
              }}
              disabled={!canMove}
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} · {r.name}
                </option>
              ))}
            </select>
            {!canMove ? <small className="field-hint">Só o Coordenador Geral muda um núcleo de região.</small> : null}
          </label>
          <div className="field">
            <span>Adubar a cada</span>
            <Pills
              label="Período de adubamento"
              options={PERIODS}
              value={period}
              onChange={(v) => {
                setPeriod(v);
                touch();
              }}
            />
          </div>

          <div className="area-list">
            <div className="area-list-head">
              <h3>Área do núcleo</h3>
              <small>{nucleo && !hadArea ? 'Ainda não desenhada' : 'Obrigatória'}</small>
            </div>
            <ul>
              {own ? (
                <AreaRow area={own} active={activeKey === own.key} outer={null} onSelect={() => pick(own.key)} onRedraw={() => redraw(own.key)} />
              ) : null}
            </ul>

            <div className="area-list-head">
              <h3>Plantios{plantios.length ? ` (${plantios.length})` : ''}</h3>
              <small>Dentro ou fora da área do núcleo</small>
            </div>
            {plantios.length ? (
              <ul>
                {plantios.map((a) => (
                  <AreaRow
                    key={a.key}
                    area={a}
                    active={activeKey === a.key}
                    outer={ownRing}
                    onSelect={() => pick(a.key)}
                    onFocusName={() => setActiveKey(a.key)}
                    onRename={(value) => update(a.key, { name: value })}
                    onRedraw={() => redraw(a.key)}
                    onRemove={() => removePlantio(a.key)}
                  />
                ))}
              </ul>
            ) : (
              <p className="area-empty">
                Nenhum plantio ainda. Um núcleo pode ter vários, inclusive fora da área dele; cada planta entra no plantio onde foi marcada.
              </p>
            )}
            <button type="button" className="add-row" onClick={addPlantio}>
              <Plus size={18} aria-hidden="true" />
              Novo plantio
            </button>
            {plantios.some((p) => p.id && p.activePlants) ? (
              <small className="field-hint">Ao remover um plantio, as plantas dele ficam sem plantio (ou entram em outro que cubra o local).</small>
            ) : null}
          </div>

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className="nucleo-editor-map" ref={mapRef}>
          <AreaEditor
            areas={areas}
            activeKey={activeKey}
            onChange={(key, next) => update(key, next)}
            onSelect={setActiveKey}
            context={neighbours}
            regionUfs={currentRegion.ufs}
            fallbackBounds={regionBounds(currentRegion.ufs) ?? placesBounds(currentRegion.places)}
            fitKey={regionId}
          />
        </div>
      </div>
    </Modal>
  );
}

const PLACEMENT = {
  dentro: 'Dentro do núcleo',
  parte: 'Parte fora do núcleo',
  fora: 'Fora do núcleo',
} as const;

/** Uma área na lista: cor, nome, tamanho (e onde fica em relação à área do núcleo), redesenhar e remover. */
function AreaRow({
  area,
  active,
  outer,
  onSelect,
  onFocusName,
  onRename,
  onRedraw,
  onRemove,
}: {
  area: DraftArea;
  active: boolean;
  /** Contorno do núcleo (fechado e válido) para dizer se o plantio fica dentro dele. */
  outer: Ring | null;
  onSelect: () => void;
  /** Ao focar o nome: seleciona sem rolar até o mapa (a pessoa está digitando). */
  onFocusName?: () => void;
  onRename?: (name: string) => void;
  onRedraw: () => void;
  onRemove?: () => void;
}) {
  const ring = area.polygon;
  const closed = area.closed && ring.length >= 3;
  const invalid = closed && selfIntersects(ring);
  const title = area.kind === 'nucleo' ? 'Contorno do núcleo' : area.name;

  let status: string;
  if (!closed) status = ring.length ? `Desenhando · ${plural(ring.length, 'ponto', 'pontos')}` : 'Desenhe no mapa';
  else if (invalid) status = 'O contorno cruza a si mesmo';
  else {
    const plants = area.kind === 'plantio' ? (area.id ? ` · ${plural(area.activePlants ?? 0, 'planta ativa', 'plantas ativas')}` : ' · novo') : '';
    status = formatArea(ring) + plants;
  }
  const placement = closed && !invalid && outer ? placementIn(ring, outer) : null;

  return (
    <li className={`area-row${active ? ' is-active' : ''}`} data-kind={area.kind}>
      <button
        type="button"
        className="area-row-pick"
        onClick={onSelect}
        aria-pressed={active}
        title={active ? 'Editando no mapa' : 'Editar no mapa'}
        aria-label={`${active ? 'Editando' : 'Editar'} ${title || 'plantio'} no mapa`}
      >
        <svg className="area-swatch" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4.5 9 11 3.8l8.5 3.4-1.6 11.6-11.4 1.6z" />
        </svg>
      </button>
      <div className="area-row-body">
        {onRename ? (
          <input
            className="area-name"
            value={area.name}
            maxLength={60}
            onChange={(e) => onRename(e.target.value)}
            onFocus={onFocusName ?? onSelect}
            aria-label="Nome do plantio"
            placeholder="Nome do plantio"
          />
        ) : (
          <button type="button" className="area-row-title" onClick={onSelect}>
            {title}
          </button>
        )}
        <small className={invalid ? 'is-invalid' : undefined}>
          {status}
          {placement ? (
            <span className="area-placement" data-placement={placement}>
              {PLACEMENT[placement]}
            </span>
          ) : null}
        </small>
      </div>
      {ring.length ? (
        <button type="button" className="icon-button" title="Desenhar de novo" aria-label={`Desenhar ${title || 'o plantio'} de novo`} onClick={onRedraw}>
          <Pencil size={16} />
        </button>
      ) : null}
      {onRemove ? (
        <button type="button" className="icon-button is-danger" title="Remover plantio" aria-label={`Remover ${title || 'plantio'}`} onClick={onRemove}>
          <Trash size={16} />
        </button>
      ) : null}
    </li>
  );
}
