import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassButton, GlassModal } from '@/components/glass';
import { MapSheet } from '@/components/MapSheet';
import { InfoTile, ProfileHeader, SectionTitle } from '@/components/profile/ProfileView';
import { SheetChip } from '@/components/sheet';
import { SyncModal, syncSummary } from '@/components/SyncStatus';
import { ThemePicker } from '@/components/ThemePicker';
import { Stepper } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSyncState } from '@/lib/sync';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme, useStyles } from '@/theme/ThemeProvider';
import { brand, fonts, spacing, type as t, type Palette } from '@/theme/tokens';

type ModalKind = 'period' | 'bug' | 'logout' | 'sync' | null;

/**
 * Preferências num painel sobre o mapa, no mesmo estilo do Perfil: o topo do perfil (com "Ver perfil") e os
 * blocos de período de adubamento, sincronização, reportar bug e sair, separados por seção.
 */
export function SettingsPanel({
  top,
  fullTop,
  onClose,
  onProfile,
  onRegions,
}: {
  top: number;
  fullTop: number;
  onClose: () => void;
  onProfile: () => void;
  /** Abre "Regiões e núcleos" (só coordenadores). */
  onRegions: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { signOut, user, isCoordinator, isGeneral } = useAuth();
  const { colors } = useTheme();
  const sync = useSyncState();
  const syncInfo = syncSummary(sync);
  const [modal, setModal] = useState<ModalKind>(null);
  const [months, setMonths] = useState(3);
  const [bug, setBug] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  // Período atual de adubamento do núcleo (aparece no bloco e atualiza depois de definir)
  const { data: prefs, reload: reloadPrefs } = useFocusQuery(() => api.preferences());
  const close = () => {
    setModal(null);
    setFeedback(null);
  };

  const openPeriod = async () => {
    setModal('period');
    try {
      setMonths((await api.preferences()).fertilizationPeriodMonths);
    } catch {
      /* mantém o valor atual */
    }
  };

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await fn();
      if (done) setFeedback(done);
      else close();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Erro');
    } finally {
      setBusy(false);
    }
  };

  const actions = (confirm: string, onConfirm: () => void, danger = false) => (
    <>
      <GlassButton style={styles.flex} variant="secondary" title="Cancelar" onPress={close} />
      <GlassButton style={styles.flex} variant={danger ? 'danger' : 'primary'} title={confirm} onPress={onConfirm} loading={busy} />
    </>
  );

  const thanks = 'Obrigado! Recebemos seu relato.';
  const closeBug = () => {
    close();
    setBug('');
  };

  const modals = (
    <>
      {/* Definir período */}
      <GlassModal
        visible={modal === 'period'}
        onClose={close}
        title="Definir período"
        icon="calendar"
        iconColor={brand.warning}
        actions={actions('Definir', () =>
          run(async () => {
            await api.setFertilizationPeriod(months);
            void reloadPrefs();
          }),
        )}
      >
        <Text style={[t.body, { color: colors.textSecondary }]}>
          Defina o período do próximo adubamento, de 3 a 6 meses. Ele vale para todas as plantas do seu núcleo e aparece no status de
          adubamento.
        </Text>
        <Stepper value={months} min={3} max={6} onChange={setMonths} />
        <Text style={[t.caption, styles.caption, { color: colors.textMuted }]}>{months} meses</Text>
        {feedback ? <Text style={styles.err}>{feedback}</Text> : null}
      </GlassModal>

      {/* Reportar bug */}
      <GlassModal
        visible={modal === 'bug'}
        onClose={closeBug}
        title="Reportar bug"
        icon="bug"
        iconColor={brand.sage}
        actions={
          feedback === thanks ? (
            <GlassButton style={styles.flex} title="Fechar" onPress={closeBug} />
          ) : (
            actions('Reportar', () => run(() => api.reportBug(bug), thanks))
          )
        }
      >
        {/* Campo grande no mesmo bloco escuro dos outros campos */}
        <View style={styles.textarea}>
          <Text style={[styles.label, { color: colors.textMuted }]}>Descrição</Text>
          <TextInput
            multiline
            value={bug}
            onChangeText={setBug}
            placeholder="Descreva com detalhes como ocorreu o bug"
            placeholderTextColor={colors.placeholder}
            selectionColor={brand.accent}
            cursorColor={brand.accent}
            style={[styles.textInput, { color: colors.text }]}
          />
        </View>
        {feedback ? <Text style={feedback === thanks ? styles.ok : styles.err}>{feedback}</Text> : null}
      </GlassModal>

      {/* Sair */}
      <GlassModal
        visible={modal === 'logout'}
        onClose={close}
        title="Sair"
        icon="log-out"
        iconColor={brand.danger}
        description={
          sync.pending
            ? `Ainda ${sync.pending === 1 ? 'há 1 alteração' : `há ${sync.pending} alterações`} deste celular sem enviar. Elas ficam guardadas e vão quando você entrar de novo com esta conta; se outra conta entrar neste celular, elas se perdem. Sair mesmo assim?`
            : 'Deseja realmente sair da aplicação?'
        }
        actions={actions('Sim', () => void signOut(), true)}
      />

      <SyncModal visible={modal === 'sync'} onClose={close} />
    </>
  );

  return (
    <MapSheet title="Preferências" top={top} fullTop={fullTop} onClose={onClose} overlay={modals} initialExpanded>
      {user ? (
        <ProfileHeader
          user={user}
          action={
            <View style={styles.center}>
              <SheetChip icon="person-outline" label="Ver perfil" accent onPress={onProfile} />
            </View>
          }
        />
      ) : null}

      <View style={styles.section}>
        <SectionTitle>Aparência</SectionTitle>
        <ThemePicker />
      </View>

      <View style={styles.section}>
        <SectionTitle>Plantio</SectionTitle>
        <InfoTile
          icon="calendar"
          color={brand.warning}
          label="Período de adubamento"
          value={prefs ? `A cada ${prefs.fertilizationPeriodMonths} meses` : 'Definir período'}
          onPress={openPeriod}
        />
        {isCoordinator ? (
          <InfoTile
            icon="map"
            color={colors.accentInk}
            label="Regiões e núcleos"
            value={isGeneral ? 'Criar e editar regiões e núcleos' : `Núcleos da ${user?.nucleo?.region?.label ?? 'sua região'}`}
            onPress={onRegions}
          />
        ) : null}
      </View>

      <View style={styles.section}>
        <SectionTitle>Sincronização</SectionTitle>
        <InfoTile icon={syncInfo.icon} color={syncInfo.color} label="Dados no servidor" value={syncInfo.text} onPress={() => setModal('sync')} />
      </View>

      <View style={styles.section}>
        <SectionTitle>Suporte</SectionTitle>
        <InfoTile
          icon="bug"
          color={brand.sage}
          label="Reportar bug"
          value="Conte o problema que encontrou"
          onPress={() => setModal('bug')}
        />
      </View>

      <View style={styles.section}>
        <SectionTitle>Conta</SectionTitle>
        <InfoTile icon="log-out" color={brand.danger} label="Sair" value="Fazer logout" danger onPress={() => setModal('logout')} />
      </View>
    </MapSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.sm },
  center: { alignItems: 'center' },
  caption: { textAlign: 'center', marginTop: -8 },
  textarea: {
    padding: spacing.md,
    minHeight: 140,
    borderRadius: 18,
    backgroundColor: colors.ink(0.06),
    borderWidth: 1,
    borderColor: colors.ink(0.14),
  },
  label: { fontFamily: fonts.medium, fontSize: 10 },
  textInput: { fontFamily: fonts.regular, fontSize: 14, flex: 1, textAlignVertical: 'top', minHeight: 100, paddingHorizontal: 0 },
  err: { color: colors.vivid(brand.danger), fontFamily: fonts.medium, fontSize: 13 },
  ok: { color: colors.vivid(brand.accent), fontFamily: fonts.medium, fontSize: 13 },
});
