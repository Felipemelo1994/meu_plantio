import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { AreaPicker } from '@/components/AreaPicker';
import type { AreaShape } from '@/components/AreaLayers';
import { GlassButton, GlassInput, GlassModal, GlassSelect, PressableScale } from '@/components/glass';
import { MapSheet } from '@/components/MapSheet';
import { MiniCard, SectionTitle } from '@/components/profile/ProfileView';
import { RoundButton, SheetChip } from '@/components/sheet';
import { PlaceShape, RegionShape } from '@/components/PlaceShape';
import { StateShape } from '@/components/StateShape';
import { EmptyState, Loading, Stepper } from '@/components/ui';
import { api, BRAZIL, normalizeCountry, regionLabel, type RegionWithNucleos } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { regionBounds, STATES } from '@/lib/brStates';
import { coveredBy, continentName, findPlace, placeName, placeNames, searchCountries, sortPlaces, togglePlace } from '@/lib/places';
import { CONTINENTS } from '@/lib/world';
import { formatArea, type Ring } from '@/lib/geo';
import { AREA_COLORS } from '@/lib/mapStyle';
import { useFocusQuery } from '@/lib/useAsync';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

type NucleoItem = RegionWithNucleos['nucleos'][number];
type Form = { kind: 'region'; region?: RegionWithNucleos } | { kind: 'nucleo'; region: RegionWithNucleos; nucleo?: NucleoItem } | null;
/** Plantio sendo montado no formulário: `id` só nos que já existem; `key` identifica na lista. */
type DraftPlantio = { key: string; id?: string; name: string; area: Ring; activePlants?: number };
/** Desenho aberto em tela cheia: a área do núcleo ou um plantio (novo ou da lista). */
type Picking = { kind: 'nucleo' } | { kind: 'plantio'; plantio: DraftPlantio; isNew: boolean } | null;

let draftKey = 0;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "Amazonas, Roraima" */
const stateNames = (ufs: string[]) => ufs.map((uf) => STATES.find((s) => s.uf === uf)?.name ?? uf).join(', ');

/**
 * Regiões e núcleos num painel sobre o mapa: o Coordenador Geral cria e edita regiões (ex.: 2ª Região = Amazonas,
 * 3ª Região = Porto Velho) e núcleos em qualquer uma; o Coordenador Regional, os núcleos da própria região.
 */
export function RegionsPanel({ top, fullTop, onClose }: { top: number; fullTop: number; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { isGeneral, refresh } = useAuth();
  const { data, loading, error, reload } = useFocusQuery(() => api.regions());
  const [form, setForm] = useState<Form>(null);
  // Campos do formulário aberto
  const [country, setCountry] = useState(BRAZIL);
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [ufs, setUfs] = useState<string[]>(['AM']);
  // Fora do Brasil: países e continentes (o país digitado já marca o lugar com o mesmo nome: "EUA", "Europa")
  const [places, setPlaces] = useState<string[]>([]);
  const [autoPlace, setAutoPlace] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [regionId, setRegionId] = useState('');
  const [period, setPeriod] = useState(3);
  const [area, setArea] = useState<Ring>([]);
  const [plantios, setPlantios] = useState<DraftPlantio[]>([]);
  const [picking, setPicking] = useState<Picking>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const regions = data ?? [];
  const nucleoCount = regions.reduce((s, r) => s + r.nucleos.length, 0);
  const plantCount = regions.reduce((s, r) => s + r.nucleos.reduce((a, n) => a + n.activePlants, 0), 0);

  /** Próximo número livre no país (a numeração recomeça em cada um). */
  const nextIn = (c: string) =>
    Math.max(1, ...regions.filter((r) => r.country.toLowerCase() === c.toLowerCase()).map((r) => r.number + 1));
  const openRegion = (region?: RegionWithNucleos) => {
    setCountry(region?.country ?? BRAZIL);
    setNumber(String(region?.number ?? nextIn(BRAZIL)));
    setName(region?.name ?? '');
    setUfs(region?.ufs.length ? region.ufs : ['AM']);
    setPlaces(region?.places ?? []);
    setAutoPlace(null);
    setQuery('');
    setFeedback(null);
    setConfirmDelete(false);
    setForm({ kind: 'region', region });
  };
  const openNucleo = (region: RegionWithNucleos, nucleo?: NucleoItem) => {
    setName(nucleo?.name ?? '');
    setRegionId(region.id);
    setPeriod(nucleo?.fertilizationPeriodMonths ?? 3);
    setArea(nucleo?.area ?? []);
    setPlantios((nucleo?.plantios ?? []).map((p) => ({ ...p, key: p.id })));
    setPicking(null);
    setFeedback(null);
    setConfirmDelete(false);
    setForm({ kind: 'nucleo', region, nucleo });
  };
  const close = () => setForm(null);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setFeedback(null);
    try {
      await fn();
      close();
      void reload();
      // O núcleo/região do próprio usuário pode ter mudado de nome
      void refresh();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Erro');
    } finally {
      setBusy(false);
    }
  };

  const changeCountry = (value: string) => {
    setCountry(value);
    // Região nova: o número sugerido acompanha o país escolhido
    if (!(form?.kind === 'region' && form.region)) setNumber(String(nextIn(normalizeCountry(value))));
    // Enquanto a pessoa não mexeu nos lugares, eles acompanham o país digitado
    if (!places.length || (autoPlace && places.length === 1 && places[0] === autoPlace)) {
      const found = findPlace(value);
      setPlaces(found ? [found] : []);
      setAutoPlace(found);
    }
  };
  const togglePlaceIn = (p: string) => setPlaces((cur) => togglePlace(cur, p));
  const results = searchCountries(query, 6);
  const saveRegion = () => {
    const n = Number(number);
    const place = normalizeCountry(country);
    if (place.length < 2) return setFeedback('Informe o país (ou continente) da região');
    if (!Number.isInteger(n) || n < 1) return setFeedback('Informe o número da região (1, 2, 3…)');
    if (name.trim().length < 2) return setFeedback('Informe o nome da região');
    if (place === BRAZIL && !ufs.length) return setFeedback('Selecione pelo menos um estado');
    if (place !== BRAZIL && !places.length) return setFeedback('Escolha pelo menos um país ou continente');
    const body = {
      country: place,
      number: n,
      name: name.trim(),
      ufs: place === BRAZIL ? ufs : [],
      places: place === BRAZIL ? [] : places,
    };
    const editing = form?.kind === 'region' ? form.region : undefined;
    void run(() => (editing ? api.updateRegion(editing.id, body) : api.createRegion(body)));
  };
  const saveNucleo = () => {
    if (name.trim().length < 2) return setFeedback('Informe o nome do núcleo');
    const editing = form?.kind === 'nucleo' ? form.nucleo : undefined;
    if (!editing && area.length < 3) return setFeedback('Desenhe a área do núcleo no mapa');
    const body = {
      name: name.trim(),
      regionId,
      fertilizationPeriodMonths: period,
      ...(area.length >= 3 ? { area } : {}),
      plantios: plantios.map((p) => ({ ...(p.id ? { id: p.id } : {}), name: p.name, area: p.area })),
    };
    void run(() => (editing ? api.updateNucleo(editing.id, body) : api.createNucleo(body)));
  };

  /** Referências no desenho: os outros núcleos da região, o núcleo (ao desenhar plantio) e os outros plantios. */
  const pickContext = (p: NonNullable<Picking>): AreaShape[] => {
    const editingId = form?.kind === 'nucleo' ? form.nucleo?.id : undefined;
    const neighbours = (regions.find((r) => r.id === regionId)?.nucleos ?? [])
      .filter((n) => n.id !== editingId && n.area)
      .map((n) => ({ id: n.id, kind: 'nucleo' as const, name: n.name, area: n.area! }));
    const own: AreaShape[] =
      p.kind === 'plantio' && area.length >= 3 ? [{ id: 'nucleo', kind: 'nucleo', name: name.trim() || 'Núcleo', area }] : [];
    const others = plantios
      .filter((q) => p.kind === 'nucleo' || q.key !== p.plantio.key)
      .map((q) => ({ id: q.key, kind: 'plantio' as const, name: q.name, area: q.area }));
    return [...neighbours, ...own, ...others];
  };

  const editingRegion = form?.kind === 'region' ? form.region : undefined;
  const editingNucleo = form?.kind === 'nucleo' ? form.nucleo : undefined;
  const canDeleteRegion = !!editingRegion && isGeneral && editingRegion.nucleos.length === 0;
  const canDeleteNucleo = !!editingNucleo && editingNucleo.users === 0 && editingNucleo.activePlants === 0;
  const regionNumber = Number(number);
  const place = normalizeCountry(country);
  const isBrazil = place === BRAZIL;
  const countries = [...new Set([BRAZIL, ...regions.map((r) => r.country)])];

  const actions = (confirm: string, onConfirm: () => void) => (
    <>
      <GlassButton style={styles.flex} variant="secondary" title="Cancelar" onPress={close} />
      <GlassButton style={styles.flex} title={confirm} onPress={onConfirm} loading={busy} />
    </>
  );
  const deleteActions = (onConfirm: () => void) => (
    <>
      <GlassButton style={styles.flex} variant="secondary" title="Voltar" onPress={() => setConfirmDelete(false)} />
      <GlassButton style={styles.flex} variant="danger" title="Remover" onPress={onConfirm} loading={busy} />
    </>
  );

  const modals = (
    <>
      {/* Nova região / editar região */}
      <GlassModal
        visible={form?.kind === 'region'}
        onClose={close}
        title={confirmDelete ? 'Remover região?' : editingRegion ? `Editar ${editingRegion.label}` : 'Nova região'}
        icon={confirmDelete ? 'trash' : 'map'}
        iconColor={confirmDelete ? brand.danger : colors.accentInk}
        description={confirmDelete && editingRegion ? `A ${editingRegion.label} (${editingRegion.name}) será removida.` : undefined}
        actions={
          confirmDelete && editingRegion
            ? deleteActions(() => void run(() => api.deleteRegion(editingRegion.id)))
            : actions(editingRegion ? 'Salvar' : 'Criar', saveRegion)
        }
      >
        {!confirmDelete ? (
          <>
            <View style={styles.preview}>
              {isBrazil ? <StateShape ufs={ufs} size={64} /> : <PlaceShape places={places} size={64} context />}
              <View style={styles.flex}>
                <Text style={styles.previewTitle}>
                  {Number.isInteger(regionNumber) && regionNumber > 0 ? regionLabel(regionNumber, place) : 'Região'}
                </Text>
                <Text style={styles.previewSub} numberOfLines={1}>
                  {name.trim() || 'Nome da região'}
                </Text>
                <Text style={styles.sub} numberOfLines={2}>
                  {isBrazil ? (ufs.length ? stateNames(ufs) : 'Nenhum estado selecionado') : places.length ? placeNames(places) : 'Nenhum país escolhido'}
                </Text>
              </View>
            </View>
            <GlassInput label="País ou continente" value={country} onChangeText={changeCountry} placeholder="Ex.: Brasil, EUA, Europa" />
            <View style={styles.ufGrid}>
              {countries.map((c) => {
                const on = c === place;
                return (
                  <PressableScale
                    key={c}
                    scaleTo={0.9}
                    onPress={() => changeCountry(c)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[styles.ufChip, styles.wideChip, on && styles.ufChipOn]}
                  >
                    <Text style={[styles.ufText, on && styles.ufTextOn]}>{c}</Text>
                  </PressableScale>
                );
              })}
            </View>
            <View style={styles.row}>
              <View style={styles.narrow}>
                <GlassInput label="Número" value={number} onChangeText={setNumber} keyboardType="number-pad" maxLength={2} />
              </View>
              <View style={styles.flex}>
                <GlassInput label="Nome" value={name} onChangeText={setName} placeholder="Ex.: Amazonas" />
              </View>
            </View>
            {isBrazil ? (
              <>
                <Text style={styles.label}>Estados da região</Text>
                <View style={styles.ufGrid}>
                  {STATES.map((s) => {
                    const on = ufs.includes(s.uf);
                    return (
                      <PressableScale
                        key={s.uf}
                        scaleTo={0.9}
                        onPress={() => setUfs((cur) => (on ? cur.filter((u) => u !== s.uf) : [...cur, s.uf]))}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={s.name}
                        style={[styles.ufChip, on && styles.ufChipOn]}
                      >
                        <Text style={[styles.ufText, on && styles.ufTextOn]}>{s.uf}</Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </>
            ) : (
              <>
                <Text style={styles.label}>Países e continentes da região</Text>
                {places.length ? (
                  <View style={styles.ufGrid}>
                    {sortPlaces(places).map((p) => (
                      <PressableScale
                        key={p}
                        scaleTo={0.92}
                        onPress={() => togglePlaceIn(p)}
                        accessibilityRole="button"
                        accessibilityLabel={`Tirar ${placeName(p)}`}
                        style={[styles.ufChip, styles.wideChip, styles.ufChipOn, styles.placeChip]}
                      >
                        <Text style={[styles.ufText, styles.ufTextOn]}>{placeName(p)}</Text>
                        <AppIcon name="close" size={14} color={colors.text} />
                      </PressableScale>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.sub}>Escolha um continente inteiro, países ou os dois (ex.: Europa e Austrália).</Text>
                )}
                <View style={styles.ufGrid}>
                  {CONTINENTS.map((c) => {
                    const on = places.includes(c.key);
                    return (
                      <PressableScale
                        key={c.key}
                        scaleTo={0.92}
                        onPress={() => togglePlaceIn(c.key)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={`${c.name} inteira`}
                        style={[styles.ufChip, styles.wideChip, on && styles.ufChipOn]}
                      >
                        <Text style={[styles.ufText, on && styles.ufTextOn]}>{c.name}</Text>
                      </PressableScale>
                    );
                  })}
                </View>
                <GlassInput
                  label="Buscar país"
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Ex.: Portugal, Japão, Holanda"
                  autoCorrect={false}
                  returnKeyType="done"
                  // O teclado continua aberto para buscar o próximo país
                  submitBehavior="submit"
                  onSubmitEditing={() => {
                    const first = results.find((c) => !coveredBy(places, c.code));
                    if (first) {
                      togglePlaceIn(first.code);
                      setQuery('');
                    }
                  }}
                />
                {query.trim() ? (
                  results.length ? (
                    <View style={styles.group}>
                      {results.map((c) => {
                        const via = coveredBy(places, c.code);
                        const on = places.includes(c.code) || !!via;
                        return (
                          <PressableScale
                            key={c.code}
                            scaleTo={0.97}
                            disabled={!!via}
                            onPress={() => togglePlaceIn(c.code)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: on, disabled: !!via }}
                            style={[styles.placeRow, on && styles.placeRowOn]}
                          >
                            <PlaceShape places={[c.code]} size={30} color={on ? colors.accentInk : colors.ink(0.8)} />
                            <View style={styles.flex}>
                              <Text style={styles.name}>{c.name}</Text>
                              <Text style={styles.sub}>{via ? `Já entra com ${continentName(via)}` : continentName(c.continent)}</Text>
                            </View>
                            {on ? <AppIcon name="checkmark-circle" size={20} color={colors.accentInk} /> : null}
                          </PressableScale>
                        );
                      })}
                    </View>
                  ) : (
                    <Text style={styles.sub}>Nenhum país com esse nome.</Text>
                  )
                ) : null}
              </>
            )}
            {canDeleteRegion ? (
              <GlassButton variant="ghost" size="sm" title="Remover região" onPress={() => setConfirmDelete(true)} />
            ) : null}
          </>
        ) : null}
        {feedback ? <Text style={styles.err}>{feedback}</Text> : null}
      </GlassModal>

      {/* Novo núcleo / editar núcleo */}
      <GlassModal
        visible={form?.kind === 'nucleo'}
        onClose={close}
        title={confirmDelete ? 'Remover núcleo?' : editingNucleo ? `Editar ${editingNucleo.name}` : 'Novo núcleo'}
        icon={confirmDelete ? 'trash' : 'leaf'}
        iconColor={confirmDelete ? brand.danger : colors.accentInk}
        description={confirmDelete && editingNucleo ? `O núcleo ${editingNucleo.name} está vazio e será removido.` : undefined}
        actions={
          confirmDelete && editingNucleo
            ? deleteActions(() => void run(() => api.deleteNucleo(editingNucleo.id)))
            : actions(editingNucleo ? 'Salvar' : 'Criar', saveNucleo)
        }
      >
        {!confirmDelete ? (
          <>
            <GlassInput label="Nome do núcleo" value={name} onChangeText={setName} placeholder="Ex.: Jardim do Norte" />
            {isGeneral ? (
              <GlassSelect
                label="Região"
                value={regionId}
                onChange={setRegionId}
                options={regions.map((r) => ({ value: r.id, label: `${r.label} · ${r.name}` }))}
              />
            ) : null}
            <Text style={styles.label}>Adubar a cada</Text>
            <Stepper value={period} min={3} max={6} onChange={setPeriod} />
            <Text style={styles.caption}>{period} meses</Text>

            <Text style={styles.label}>Área do núcleo</Text>
            <PressableScale
              onPress={() => setPicking({ kind: 'nucleo' })}
              scaleTo={0.98}
              accessibilityRole="button"
              accessibilityLabel={area.length >= 3 ? 'Editar a área do núcleo' : 'Desenhar a área do núcleo'}
            >
              <View style={[styles.areaRow, area.length < 3 && styles.areaRowEmpty]}>
                <View style={[styles.areaIcon, { backgroundColor: AREA_COLORS.nucleo + '26' }]}>
                  <AppIcon name="shapes-outline" size={18} color={AREA_COLORS.nucleo} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name}>{area.length >= 3 ? formatArea(area) : 'Desenhar no mapa'}</Text>
                  <Text style={styles.sub}>
                    {area.length >= 3 ? `${area.length} pontos · tocar para ajustar` : 'Obrigatório para núcleos novos'}
                  </Text>
                </View>
                <AppIcon name="chevron-forward" size={18} color={colors.ink(0.45)} />
              </View>
            </PressableScale>

            <View style={styles.plantioHead}>
              <Text style={[styles.label, styles.flex]}>Plantios{plantios.length ? ` (${plantios.length})` : ''}</Text>
              <SheetChip
                icon="add"
                label="Novo plantio"
                accent
                onPress={() =>
                  setPicking({
                    kind: 'plantio',
                    isNew: true,
                    plantio: { key: `novo-${++draftKey}`, name: `Plantio ${plantios.length + 1}`, area: [] },
                  })
                }
              />
            </View>
            {/* Parte do formulário: com muitos plantios (ou o teclado aberto), a folha inteira rola */}
            <View style={styles.group}>
              {plantios.map((p) => (
                <PressableScale
                  key={p.key}
                  onPress={() => setPicking({ kind: 'plantio', isNew: false, plantio: p })}
                  scaleTo={0.98}
                  accessibilityRole="button"
                  accessibilityLabel={`Plantio ${p.name}, editar`}
                >
                  <View style={styles.areaRow}>
                    <View style={[styles.areaIcon, { backgroundColor: AREA_COLORS.plantio + '26' }]}>
                      <AppIcon name="leaf-outline" size={18} color={AREA_COLORS.plantio} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.name} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.sub}>
                        {formatArea(p.area)}
                        {p.activePlants != null ? ` · ${plural(p.activePlants, 'planta', 'plantas')}` : ' · novo'}
                      </Text>
                    </View>
                    <AppIcon name="create-outline" size={18} color={colors.ink(0.55)} />
                  </View>
                </PressableScale>
              ))}
            </View>
            {!plantios.length ? (
              <Text style={styles.sub}>
                Um núcleo pode ter vários plantios, inclusive fora da área dele. Cada planta entra no plantio onde foi marcada.
              </Text>
            ) : null}

            {picking ? (
              <AreaPicker
                visible
                title={
                  picking.kind === 'nucleo' ? `Área de ${name.trim() || 'novo núcleo'}` : picking.isNew ? 'Novo plantio' : 'Editar plantio'
                }
                initial={picking.kind === 'nucleo' ? area : picking.plantio.area}
                initialName={picking.kind === 'plantio' ? picking.plantio.name : undefined}
                nameLabel={picking.kind === 'plantio' ? 'Nome do plantio' : undefined}
                color={picking.kind === 'nucleo' ? AREA_COLORS.nucleo : AREA_COLORS.plantio}
                context={pickContext(picking)}
                fallback={regionBounds(regions.find((r) => r.id === regionId)?.ufs)}
                regionUfs={regions.find((r) => r.id === regionId)?.ufs}
                startOnRegion={picking.kind === 'nucleo'}
                onClose={() => setPicking(null)}
                onRemove={
                  picking.kind === 'plantio' && !picking.isNew
                    ? () => {
                        setPlantios((list) => list.filter((q) => q.key !== picking.plantio.key));
                        setPicking(null);
                      }
                    : undefined
                }
                onConfirm={({ area: drawn, name: plantioName }) => {
                  if (picking.kind === 'nucleo') setArea(drawn);
                  else {
                    const taken = plantios.some(
                      (q) => q.key !== picking.plantio.key && q.name.toLocaleLowerCase('pt-BR') === plantioName.toLocaleLowerCase('pt-BR'),
                    );
                    if (taken) {
                      setFeedback(`Já existe um plantio chamado ${plantioName}`);
                      setPicking(null);
                      return;
                    }
                    const saved = { ...picking.plantio, name: plantioName, area: drawn };
                    setPlantios((list) =>
                      list.some((q) => q.key === saved.key) ? list.map((q) => (q.key === saved.key ? saved : q)) : [...list, saved],
                    );
                  }
                  setPicking(null);
                }}
              />
            ) : null}

            {canDeleteNucleo ? (
              <GlassButton variant="ghost" size="sm" title="Remover núcleo" onPress={() => setConfirmDelete(true)} />
            ) : null}
          </>
        ) : null}
        {feedback ? <Text style={styles.err}>{feedback}</Text> : null}
      </GlassModal>
    </>
  );

  return (
    <MapSheet
      title="Regiões e núcleos"
      top={top}
      fullTop={fullTop}
      onClose={onClose}
      overlay={modals}
      initialExpanded
      right={isGeneral ? <RoundButton icon="add" label="Nova região" onPress={() => openRegion()} /> : undefined}
    >
      <View style={styles.cards}>
        <MiniCard label="Regiões" value={data ? String(regions.length) : '—'} />
        <MiniCard label="Núcleos" value={data ? String(nucleoCount) : '—'} />
        <MiniCard label="Plantas ativas" value={data ? String(plantCount) : '—'} />
      </View>

      {loading && !data ? (
        <Loading />
      ) : regions.length ? (
        regions.map((r) => (
          <View key={r.id} style={styles.group}>
            <SectionTitle>{`${r.label} · ${r.name}`}</SectionTitle>
            <RegionTileWrap onPress={isGeneral ? () => openRegion(r) : undefined} label={`${r.label}, ${r.name}, editar`}>
              <View style={styles.regionTile}>
                <View style={styles.shape}>
                  <RegionShape region={r} size={48} context />
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{r.number}ª</Text>
                  </View>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {r.label} · {r.name}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {r.ufs.length ? stateNames(r.ufs) : r.places.length ? placeNames(r.places) : r.country} ·{' '}
                    {plural(r.nucleos.length, 'núcleo', 'núcleos')}
                  </Text>
                </View>
                {isGeneral ? <AppIcon name="create-outline" size={18} color={colors.ink(0.55)} /> : null}
              </View>
            </RegionTileWrap>

            {r.nucleos.map((n) => (
              <PressableScale
                key={n.id}
                onPress={() => openNucleo(r, n)}
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityLabel={`Núcleo ${n.name}, editar`}
              >
                <View style={styles.tile}>
                  <View style={styles.leaf}>
                    <AppIcon name="nucleo" size={20} color={colors.accentInk} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>
                      {n.name}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      A cada {n.fertilizationPeriodMonths} meses · {plural(n.users, 'pessoa', 'pessoas')} ·{' '}
                      {plural(n.activePlants, 'planta', 'plantas')}
                      {n.plantios?.length ? ` · ${plural(n.plantios.length, 'plantio', 'plantios')}` : ''}
                    </Text>
                    {n.area ? null : <Text style={styles.warn}>Sem área no mapa: toque para desenhar</Text>}
                  </View>
                  <AppIcon name="chevron-forward" size={18} color={colors.ink(0.45)} />
                </View>
              </PressableScale>
            ))}
            {!r.nucleos.length ? <Text style={styles.empty}>Nenhum núcleo nesta região ainda.</Text> : null}
            <View style={styles.center}>
              <SheetChip icon="add" label={`Novo núcleo na ${r.label}`} accent onPress={() => openNucleo(r)} />
            </View>
          </View>
        ))
      ) : (
        <EmptyState
          icon="map-outline"
          title={error ? 'Erro ao carregar' : 'Nenhuma região ainda'}
          message={error ?? (isGeneral ? 'Crie a primeira região no botão +' : undefined)}
        />
      )}
    </MapSheet>
  );
}

/** Só o Coordenador Geral edita a região: para os demais, o bloco não é um botão. */
function RegionTileWrap({ onPress, label, children }: { onPress?: () => void; label: string; children: ReactNode }) {
  if (!onPress) return <>{children}</>;
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={label}>
      {children}
    </PressableScale>
  );
}

const tile = (colors: Palette) =>
  ({
    borderRadius: 18,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  }) as const;

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center' },
  row: { flexDirection: 'row', gap: spacing.sm },
  narrow: { width: 96 },
  cards: { flexDirection: 'row', gap: spacing.sm },
  group: { gap: spacing.sm },
  regionTile: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  tile: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginLeft: spacing.md },
  shape: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink(0.05),
  },
  badge: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    minWidth: 28,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: brand.accentDeep,
    borderWidth: 1,
    borderColor: 'rgba(75,227,143,0.5)',
    alignItems: 'center',
  },
  badgeText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17 },
  leaf: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,167,99,0.16)',
  },
  name: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  sub: { color: colors.ink(0.55), fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
  empty: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 13, textAlign: 'center', paddingVertical: spacing.sm },
  preview: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  previewTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26 },
  previewSub: { color: colors.ink(0.65), fontFamily: fonts.regular, fontSize: 13 },
  label: { color: colors.ink(0.6), fontFamily: fonts.medium, fontSize: 12, marginBottom: -4 },
  caption: { color: colors.ink(0.55), fontFamily: fonts.regular, fontSize: 12, textAlign: 'center', marginTop: -8 },
  err: { color: colors.vivid(brand.danger), fontFamily: fonts.medium, fontSize: 13 },
  warn: { color: colors.vivid(brand.warning), fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  ufGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  ufChip: {
    width: 46,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink(0.06),
    borderWidth: 1,
    borderColor: colors.ink(0.12),
  },
  ufChipOn: { backgroundColor: brand.accentDeep, borderColor: 'rgba(75,227,143,0.6)' },
  /** Chip com o nome inteiro (país, continente), em vez da sigla do estado. */
  wideChip: { width: undefined, paddingHorizontal: 12 },
  placeChip: { flexDirection: 'row', gap: 6, paddingRight: 8 },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  placeRowOn: { borderColor: 'rgba(75,227,143,0.4)' },
  ufText: { color: colors.ink(0.7), fontFamily: fonts.semibold, fontSize: 13 },
  ufTextOn: { color: colors.text },
  areaRow: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  areaRowEmpty: { borderStyle: 'dashed', borderColor: 'rgba(75,227,143,0.5)', borderWidth: 1 },
  areaIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  plantioHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
});
