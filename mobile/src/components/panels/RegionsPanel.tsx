import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GlassButton, GlassInput, GlassModal, GlassSelect, PressableScale } from '@/components/glass';
import { MapSheet } from '@/components/MapSheet';
import { MiniCard, SectionTitle } from '@/components/profile/ProfileView';
import { RoundButton, SheetChip } from '@/components/sheet';
import { StateShape } from '@/components/StateShape';
import { EmptyState, Loading, Stepper } from '@/components/ui';
import { api, type RegionWithNucleos } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATES } from '@/lib/brStates';
import { useFocusQuery } from '@/lib/useAsync';
import { brand, fonts, spacing } from '@/theme/tokens';

type NucleoItem = RegionWithNucleos['nucleos'][number];
type Form = { kind: 'region'; region?: RegionWithNucleos } | { kind: 'nucleo'; region: RegionWithNucleos; nucleo?: NucleoItem } | null;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "Amazonas, Roraima" */
const stateNames = (ufs: string[]) => ufs.map((uf) => STATES.find((s) => s.uf === uf)?.name ?? uf).join(', ');

/**
 * Regiões e núcleos num painel sobre o mapa: o Coordenador Geral cria e edita regiões (ex.: 2ª Região = Amazonas,
 * 3ª Região = Porto Velho) e núcleos em qualquer uma; o Coordenador Regional, os núcleos da própria região.
 */
export function RegionsPanel({ top, fullTop, onClose }: { top: number; fullTop: number; onClose: () => void }) {
  const { isGeneral, refresh } = useAuth();
  const { data, loading, error, reload } = useFocusQuery(() => api.regions());
  const [form, setForm] = useState<Form>(null);
  // Campos do formulário aberto
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [ufs, setUfs] = useState<string[]>(['AM']);
  const [regionId, setRegionId] = useState('');
  const [period, setPeriod] = useState(3);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const regions = data ?? [];
  const nucleoCount = regions.reduce((s, r) => s + r.nucleos.length, 0);
  const plantCount = regions.reduce((s, r) => s + r.nucleos.reduce((a, n) => a + n.activePlants, 0), 0);

  const openRegion = (region?: RegionWithNucleos) => {
    setNumber(String(region?.number ?? Math.max(1, ...regions.map((r) => r.number + 1))));
    setName(region?.name ?? '');
    setUfs(region?.ufs ?? ['AM']);
    setFeedback(null);
    setConfirmDelete(false);
    setForm({ kind: 'region', region });
  };
  const openNucleo = (region: RegionWithNucleos, nucleo?: NucleoItem) => {
    setName(nucleo?.name ?? '');
    setRegionId(region.id);
    setPeriod(nucleo?.fertilizationPeriodMonths ?? 3);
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

  const saveRegion = () => {
    const n = Number(number);
    if (!Number.isInteger(n) || n < 1) return setFeedback('Informe o número da região (1, 2, 3…)');
    if (name.trim().length < 2) return setFeedback('Informe o nome da região');
    if (!ufs.length) return setFeedback('Selecione pelo menos um estado');
    const body = { number: n, name: name.trim(), ufs };
    const editing = form?.kind === 'region' ? form.region : undefined;
    void run(() => (editing ? api.updateRegion(editing.id, body) : api.createRegion(body)));
  };
  const saveNucleo = () => {
    if (name.trim().length < 2) return setFeedback('Informe o nome do núcleo');
    const body = { name: name.trim(), regionId, fertilizationPeriodMonths: period };
    const editing = form?.kind === 'nucleo' ? form.nucleo : undefined;
    void run(() => (editing ? api.updateNucleo(editing.id, body) : api.createNucleo(body)));
  };

  const editingRegion = form?.kind === 'region' ? form.region : undefined;
  const editingNucleo = form?.kind === 'nucleo' ? form.nucleo : undefined;
  const canDeleteRegion = !!editingRegion && isGeneral && editingRegion.nucleos.length === 0;
  const canDeleteNucleo = !!editingNucleo && editingNucleo.users === 0 && editingNucleo.activePlants === 0;
  const regionNumber = Number(number);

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
        iconColor={confirmDelete ? brand.danger : brand.accentBright}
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
              <StateShape ufs={ufs} size={64} />
              <View style={styles.flex}>
                <Text style={styles.previewTitle}>
                  {Number.isInteger(regionNumber) && regionNumber > 0 ? `${regionNumber}ª Região` : 'Região'}
                </Text>
                <Text style={styles.previewSub} numberOfLines={1}>
                  {name.trim() || 'Nome da região'}
                </Text>
                <Text style={styles.sub} numberOfLines={2}>
                  {ufs.length ? stateNames(ufs) : 'Nenhum estado selecionado'}
                </Text>
              </View>
            </View>
            <View style={styles.row}>
              <View style={styles.narrow}>
                <GlassInput label="Número" value={number} onChangeText={setNumber} keyboardType="number-pad" maxLength={2} />
              </View>
              <View style={styles.flex}>
                <GlassInput label="Nome" value={name} onChangeText={setName} placeholder="Ex.: Amazonas" />
              </View>
            </View>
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
        iconColor={confirmDelete ? brand.danger : brand.accentBright}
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
                  <StateShape ufs={r.ufs} size={48} />
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{r.number}ª</Text>
                  </View>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {r.label} · {r.name}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {stateNames(r.ufs)} · {plural(r.nucleos.length, 'núcleo', 'núcleos')}
                  </Text>
                </View>
                {isGeneral ? <Ionicons name="create-outline" size={18} color="rgba(255,255,255,0.55)" /> : null}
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
                    <Ionicons name="leaf" size={18} color={brand.accentBright} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>
                      {n.name}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      A cada {n.fertilizationPeriodMonths} meses · {plural(n.users, 'pessoa', 'pessoas')} ·{' '}
                      {plural(n.activePlants, 'planta', 'plantas')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.45)" />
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

const TILE = {
  borderRadius: 18,
  backgroundColor: 'rgba(255,255,255,0.06)',
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: 'rgba(255,255,255,0.12)',
} as const;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center' },
  row: { flexDirection: 'row', gap: spacing.sm },
  narrow: { width: 96 },
  cards: { flexDirection: 'row', gap: spacing.sm },
  group: { gap: spacing.sm },
  regionTile: { ...TILE, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  tile: { ...TILE, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginLeft: spacing.md },
  shape: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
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
  badgeText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17 },
  leaf: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,167,99,0.16)',
  },
  name: { color: '#fff', fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  sub: { color: 'rgba(255,255,255,0.55)', fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
  empty: { color: 'rgba(255,255,255,0.5)', fontFamily: fonts.regular, fontSize: 13, textAlign: 'center', paddingVertical: spacing.sm },
  preview: { ...TILE, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  previewTitle: { color: '#fff', fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26 },
  previewSub: { color: 'rgba(255,255,255,0.65)', fontFamily: fonts.regular, fontSize: 13 },
  label: { color: 'rgba(255,255,255,0.6)', fontFamily: fonts.medium, fontSize: 12, marginBottom: -4 },
  caption: { color: 'rgba(255,255,255,0.55)', fontFamily: fonts.regular, fontSize: 12, textAlign: 'center', marginTop: -8 },
  err: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13 },
  ufGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  ufChip: {
    width: 46,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  ufChipOn: { backgroundColor: brand.accentDeep, borderColor: 'rgba(75,227,143,0.6)' },
  ufText: { color: 'rgba(255,255,255,0.7)', fontFamily: fonts.semibold, fontSize: 13 },
  ufTextOn: { color: '#fff' },
});
