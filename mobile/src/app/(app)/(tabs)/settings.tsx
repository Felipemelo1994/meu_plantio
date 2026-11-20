import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassButton, GlassHeader, GlassModal, GlassSurface } from '@/components/glass';
import { MenuRow, Screen, Stepper } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

type ModalKind = 'period' | 'theme' | 'bug' | 'logout' | null;

/** Preferências (V2.0 "Android Small - 5", com os modais 32–35). */
export default function SettingsScreen() {
  const { signOut } = useAuth();
  const { colors, scheme, setMode } = useTheme();
  const [modal, setModal] = useState<ModalKind>(null);
  const [months, setMonths] = useState(3);
  const [theme, setTheme] = useState<'CLARO' | 'ESCURO'>(scheme === 'dark' ? 'ESCURO' : 'CLARO');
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

  return (
    <Screen header={<GlassHeader title="Preferências" back={false} />} withTabBar>
      <MenuRow icon="calendar" title="Definir período" description="Defina um período para o próximo adubamento" onPress={openPeriod} />
      <MenuRow icon="contrast" title="Tema" description="Defina o tema do app" onPress={() => setModal('theme')} />
      <MenuRow icon="bug" title="Reportar bug" description="Reporte o bug encontrado aqui" onPress={() => setModal('bug')} />
      <MenuRow icon="log-out" title="Sair" description="Fazer logout" onPress={() => setModal('logout')} danger />

      {/* Definir período */}
      <GlassModal
        visible={modal === 'period'}
        onClose={close}
        title="Definir período"
        actions={actions('Definir', () => run(() => api.setFertilizationPeriod(months)))}
      >
        <Text style={[t.body, { color: brand.green }]}>
          Você só pode definir o período do próximo adubamento de 3 à 6 meses. Essa notificação do próximo adubamento será
          para todas as plantas do seu plantio e será indicado pelo status de adubamento.
        </Text>
        <Stepper value={months} min={3} max={6} onChange={setMonths} />
        <Text style={[t.caption, styles.center, { color: colors.textMuted }]}>{months} meses</Text>
        {feedback ? <Text style={styles.err}>{feedback}</Text> : null}
      </GlassModal>

      {/* Tema */}
      <GlassModal
        visible={modal === 'theme'}
        onClose={close}
        title="Tema"
        actions={actions('Salvar', () =>
          run(async () => {
            await api.setTheme(theme);
            setMode(theme === 'ESCURO' ? 'dark' : 'light');
          }),
        )}
      >
        <View style={styles.themeRow}>
          {(['CLARO', 'ESCURO'] as const).map((opt) => {
            const selected = theme === opt;
            return (
              <GlassButton
                key={opt}
                style={styles.flex}
                variant={selected ? 'primary' : 'secondary'}
                title={opt === 'CLARO' ? 'Claro' : 'Escuro'}
                onPress={() => setTheme(opt)}
              />
            );
          })}
        </View>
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
          feedback === 'Obrigado! Recebemos seu relato.' ? (
            <GlassButton
              style={styles.flex}
              title="Fechar"
              onPress={() => {
                close();
                setBug('');
              }}
            />
          ) : (
            actions('Reportar', () => run(() => api.reportBug(bug), 'Obrigado! Recebemos seu relato.'))
          )
        }
      >
        <GlassSurface flat radius={radius.md} style={[styles.textarea, { borderColor: colors.hairline }]}>
          <Text style={[styles.label, { color: colors.textMuted }]}>Descrição</Text>
          <TextInput
            multiline
            value={bug}
            onChangeText={setBug}
            placeholder="Descreva com detalhes como ocorreu o bug"
            placeholderTextColor={colors.placeholder}
            style={[styles.textInput, { color: colors.text }]}
          />
        </GlassSurface>
        {feedback ? <Text style={feedback.startsWith('Obrigado') ? styles.ok : styles.err}>{feedback}</Text> : null}
      </GlassModal>

      {/* Sair */}
      <GlassModal
        visible={modal === 'logout'}
        onClose={close}
        title="Sair"
        description="Deseja realmente sair da aplicação?"
        actions={actions('Sim', () => void signOut(), true)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center', marginTop: -8 },
  themeRow: { flexDirection: 'row', gap: spacing.md },
  textarea: { padding: spacing.md, borderWidth: 1, minHeight: 140 },
  label: { fontFamily: fonts.medium, fontSize: 10 },
  textInput: { fontFamily: fonts.regular, fontSize: 14, flex: 1, textAlignVertical: 'top', minHeight: 100 },
  err: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13 },
  ok: { color: brand.green, fontFamily: fonts.medium, fontSize: 13 },
});
