import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { GlassButton, GlassModal, GlassModalScroll } from '@/components/glass';
import { formatDate } from '@/lib/format';
import { clearFailures, syncNow, useSyncState, type SyncState } from '@/lib/sync';
import { useStyles, useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, spacing, type as t, type Palette } from '@/theme/tokens';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const waiting = (n: number) => plural(n, 'alteração aguardando envio', 'alterações aguardando envio');

/** "agora", "há 5 min", "há 2 h" ou a data. */
export function syncedAgo(iso: string | null) {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  return `em ${formatDate(iso, '/')}`;
}

/** Ícone, cor e frase curta da situação da sincronização. */
export function syncSummary(s: SyncState): { icon: AppIconName; color: string; text: string } {
  switch (s.status) {
    case 'syncing':
      return { icon: 'sync', color: brand.accent, text: 'Sincronizando…' };
    case 'offline':
      return {
        icon: 'cloud-slash',
        color: brand.warning,
        text: s.pending ? `Sem conexão · ${waiting(s.pending)}` : 'Sem conexão com o servidor',
      };
    case 'auth':
      return { icon: 'cloud-exclamation', color: brand.danger, text: 'Entre de novo para enviar as alterações' };
    case 'error':
      return { icon: 'cloud-exclamation', color: brand.danger, text: s.message ?? 'Não foi possível sincronizar' };
    case 'off':
      return { icon: 'cloud-slash', color: brand.sage, text: s.message ?? 'Sincronização desligada' };
    default:
      if (s.pending) return { icon: 'cloud-upload', color: brand.warning, text: waiting(s.pending) };
      if (s.failures.length) {
        return {
          icon: 'cloud-exclamation',
          color: brand.warning,
          text: `Tudo enviado · ${plural(s.failures.length, 'alteração não aceita', 'alterações não aceitas')}`,
        };
      }
      return { icon: 'cloud-check', color: brand.greenLight, text: `Tudo enviado · ${syncedAgo(s.lastSyncAt)}` };
  }
}

/** Nuvem discreta (para o topo da tela principal): só aparece com pendências, sem conexão ou com algum problema. */
export function SyncBadge({ size = 14 }: { size?: number }) {
  const s = useSyncState();
  const show = s.pending > 0 || s.status === 'offline' || s.status === 'auth' || s.status === 'error';
  if (!show || s.status === 'off') return null;
  const { icon, color, text } = syncSummary(s);
  return <AppIcon name={icon} size={size} color={color} accessibilityLabel={text} />;
}

/** Detalhes da sincronização: situação, último envio, o que o servidor recusou e "Sincronizar agora". */
export function SyncModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const s = useSyncState();
  const [clearing, setClearing] = useState(false);
  const { icon, color, text } = syncSummary(s);
  const busy = s.status === 'syncing';

  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      scroll={false}
      title="Sincronização"
      icon={icon}
      iconColor={color}
      actions={
        <>
          <GlassButton style={styles.flex} variant="secondary" title="Fechar" onPress={onClose} />
          <GlassButton
            style={styles.flex}
            title="Sincronizar agora"
            loading={busy}
            disabled={s.status === 'off'}
            onPress={() => void syncNow()}
          />
        </>
      }
    >
      <Text style={[t.body, { color: colors.text }]}>{text}</Text>
      {/* Com tudo em dia, a frase de cima já diz quando foi */}
      {s.status !== 'idle' || s.pending || s.failures.length ? (
        <Text style={[t.caption, { color: colors.textMuted }]}>Última sincronização: {syncedAgo(s.lastSyncAt)}</Text>
      ) : null}
      <Text style={[t.caption, { color: colors.textSecondary }]}>
        {s.status === 'auth'
          ? 'Saia e entre de novo, com internet. As alterações continuam guardadas neste celular e são enviadas em seguida.'
          : 'Tudo o que você faz fica salvo no celular e é enviado sozinho quando há internet.'}
      </Text>

      {s.failures.length ? (
        <View style={styles.failures}>
          <View style={styles.failHead}>
            <AppIcon name="alert-circle-outline" size={16} color={brand.danger} />
            <Text style={[styles.failTitle, { color: colors.text }]}>
              {plural(s.failures.length, 'alteração não aceita', 'alterações não aceitas')} pelo servidor
            </Text>
          </View>
          <GlassModalScroll style={styles.failList} contentContainerStyle={styles.failItems} showsVerticalScrollIndicator={false}>
            {s.failures.map((f) => (
              <View key={f.id} style={styles.failItem}>
                <Text style={[styles.failLabel, { color: colors.text }]}>{f.label}</Text>
                <Text style={[t.caption, { color: colors.vivid(brand.danger) }]}>{f.message}</Text>
              </View>
            ))}
          </GlassModalScroll>
          <GlassButton
            variant="secondary"
            title="Limpar lista"
            loading={clearing}
            onPress={async () => {
              setClearing(true);
              try {
                await clearFailures();
              } finally {
                setClearing(false);
              }
            }}
          />
        </View>
      ) : null}
    </GlassModal>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    failures: { gap: spacing.sm, marginTop: spacing.xs },
    failHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    failTitle: { fontFamily: fonts.semibold, fontSize: 13 },
    failList: { maxHeight: 220 },
    failItems: { gap: spacing.sm },
    failItem: { padding: spacing.sm, borderRadius: 14, backgroundColor: colors.ink(0.06), gap: 2 },
    failLabel: { fontFamily: fonts.medium, fontSize: 13 },
  });
