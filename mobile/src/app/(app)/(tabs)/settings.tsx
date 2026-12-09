import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { GlassButton, GlassModal, GlassSurface, PressableScale } from '@/components/glass';
import { HeroArt, SheetScreen } from '@/components/sheet';
import { Avatar, ListGroup, MenuRow, Stepper } from '@/components/ui';
import { api, roleLabel } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

type ModalKind = 'period' | 'bug' | 'logout' | null;

/** Preferências: período de adubamento, reportar bug e sair. */
export default function SettingsScreen() {
  const { signOut, user } = useAuth();
  const { colors } = useTheme();
  const [modal, setModal] = useState<ModalKind>(null);
  const [months, setMonths] = useState(3);
  const [bug, setBug] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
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

  const modals = (
    <>
      {/* Definir período */}
      <GlassModal
        visible={modal === 'period'}
        onClose={close}
        title="Definir período"
        actions={actions('Definir', () => run(() => api.setFertilizationPeriod(months)))}
      >
        <Text style={[t.body, { color: colors.textSecondary }]}>
          Defina o período do próximo adubamento, de 3 a 6 meses. Ele vale para todas as plantas do seu núcleo e aparece no status de
          adubamento.
        </Text>
        <Stepper value={months} min={3} max={6} onChange={setMonths} />
        <Text style={[t.caption, styles.center, { color: colors.textMuted }]}>{months} meses</Text>
        {feedback ? <Text style={styles.err}>{feedback}</Text> : null}
      </GlassModal>

      {/* Reportar bug */}
      <GlassModal
        visible={modal === 'bug'}
        onClose={() => {
          close();
          setBug('');
        }}
        title="Reportar bug"
        actions={
          feedback === thanks ? (
            <GlassButton
              style={styles.flex}
              title="Fechar"
              onPress={() => {
                close();
                setBug('');
              }}
            />
          ) : (
            actions('Reportar', () => run(() => api.reportBug(bug), thanks))
          )
        }
      >
        <GlassSurface flat radius={radius.md} style={styles.textarea}>
          <Text style={[styles.label, { color: colors.textMuted }]}>Descrição</Text>
          <TextInput
            multiline
            value={bug}
            onChangeText={setBug}
            placeholder="Descreva com detalhes como ocorreu o bug"
            placeholderTextColor={colors.placeholder}
            selectionColor={brand.accent}
            style={[styles.textInput, { color: colors.text }]}
          />
        </GlassSurface>
        {feedback ? <Text style={feedback === thanks ? styles.ok : styles.err}>{feedback}</Text> : null}
      </GlassModal>

      {/* Sair */}
      <GlassModal
        visible={modal === 'logout'}
        onClose={close}
        title="Sair"
        description="Deseja realmente sair da aplicação?"
        actions={actions('Sim', () => void signOut(), true)}
      />
    </>
  );

  return (
    <SheetScreen
      withTabBar
      back={false}
      heroHeight={0.4}
      title="Preferências"
      hero={<HeroArt icon="settings-outline" />}
      heroContent={
        // Cartão do perfil sobre o topo: abre o Perfil
        <PressableScale onPress={() => router.push('/profile')} scaleTo={0.97} accessibilityRole="button" accessibilityLabel="Ver perfil">
          <View style={styles.profile}>
            <Avatar name={user?.name ?? ''} uri={user?.avatarUrl} size={64} />
            <View style={styles.flex}>
              <Text style={styles.eyebrow}>Preferências</Text>
              <Text style={styles.name} numberOfLines={1}>
                {user?.name}
              </Text>
              <Text style={styles.role} numberOfLines={1}>
                {user ? `${roleLabel[user.role]} · Núcleo ${user.nucleo.name}` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="rgba(255,255,255,0.7)" />
          </View>
        </PressableScale>
      }
      overlay={modals}
    >
      <ListGroup>
        <MenuRow icon="calendar-outline" title="Definir período" description="Período do próximo adubamento" onPress={openPeriod} />
        <MenuRow
          icon="bug-outline"
          title="Reportar bug"
          description="Conte o problema que encontrou"
          onPress={() => setModal('bug')}
          separator
        />
      </ListGroup>
      <ListGroup>
        <MenuRow icon="log-out-outline" title="Sair" description="Fazer logout" onPress={() => setModal('logout')} danger />
      </ListGroup>
    </SheetScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  eyebrow: { color: brand.sage, fontFamily: fonts.medium, fontSize: 13 },
  name: { color: '#fff', fontFamily: fonts.semibold, fontSize: 24, lineHeight: 31 },
  role: { color: 'rgba(255,255,255,0.72)', fontFamily: fonts.regular, fontSize: 13 },
  center: { textAlign: 'center', marginTop: -8 },
  textarea: { padding: spacing.md, minHeight: 140 },
  label: { fontFamily: fonts.medium, fontSize: 10 },
  textInput: { fontFamily: fonts.regular, fontSize: 14, flex: 1, textAlignVertical: 'top', minHeight: 100 },
  err: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13 },
  ok: { color: brand.accent, fontFamily: fonts.medium, fontSize: 13 },
});
