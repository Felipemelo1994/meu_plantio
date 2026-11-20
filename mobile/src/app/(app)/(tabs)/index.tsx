import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackground, GlassSurface, TAB_BAR_SPACE } from '@/components/glass';
import { Avatar } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatPercent } from '@/lib/format';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

/** Home (V2.0 "Android Small - 1"): saudação, card de estatísticas e atalhos. */
export default function HomeScreen() {
  const { user, isCoordinator } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { data, refreshing, reload, error } = useFocusQuery(api.dashboard);

  const stats = [
    { label: 'Adubadas', value: data?.fertilized.percent ?? 0, color: brand.sage },
    { label: 'Próximas do adubamento', value: data?.near.percent ?? 0, color: brand.warning },
    { label: 'Não adubadas', value: data?.notFertilized.percent ?? 0, color: brand.danger },
  ];

  return (
    <AmbientBackground>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.sm, paddingBottom: TAB_BAR_SPACE }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={brand.green} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Cabeçalho: avatar + saudação + marca */}
        <Pressable onPress={() => router.push('/profile')} accessibilityRole="button" accessibilityLabel="Ver perfil">
          <GlassSurface radius={radius.lg} interactive style={styles.header}>
            <Avatar name={user?.name ?? ''} uri={user?.avatarUrl} size={44} />
            <View style={styles.flex}>
              <Text style={[styles.hello, { color: colors.text }]} numberOfLines={1}>
                Olá {user?.name}!
              </Text>
              <Text style={[t.caption, { color: colors.textMuted }]}>Núcleo {user?.nucleo.name}</Text>
            </View>
            <Text style={styles.brandName}>Meu Plantio</Text>
          </GlassSurface>
        </Pressable>

        {/* Card principal de estatísticas */}
        <Pressable onPress={() => router.push('/plants')} accessibilityRole="button">
          <GlassSurface radius={radius.lg + 4} style={styles.stats}>
            <View style={styles.statsTop}>
              <View style={styles.flex}>
                <Text style={[t.display, { color: brand.greenDark }]}>{data?.speciesCount ?? '–'}</Text>
                <Text style={[t.bodyMedium, { color: colors.textSecondary }]}>Espécies de plantas</Text>
                <Text style={[t.caption, { color: colors.textMuted }]}>{data?.totalPlants ?? 0} plantas ativas no núcleo</Text>
              </View>
              <GlassSurface radius={40} style={styles.plantBubble}>
                <Ionicons name="leaf" size={36} color={brand.green} />
              </GlassSurface>
            </View>
            <View style={styles.statsRow}>
              {stats.map((s) => (
                <View key={s.label} style={styles.stat}>
                  <Text style={[styles.statValue, { color: s.color }]}>{formatPercent(s.value)}</Text>
                  <Text style={[t.caption, { color: colors.textMuted }]} numberOfLines={2}>
                    {s.label}
                  </Text>
                </View>
              ))}
            </View>
            {error ? <Text style={[t.caption, { color: brand.danger }]}>{error}</Text> : null}
          </GlassSurface>
        </Pressable>

        {/* Atalhos */}
        <View style={styles.shortcuts}>
          <Shortcut icon="leaf" label={'Gerenciar\nPlantio'} onPress={() => router.push('/plants')} />
          <Shortcut icon="people" label={'Gerenciar\nUsuários'} onPress={() => router.push('/users')} />
        </View>
        <View style={styles.shortcuts}>
          <Shortcut icon="add-circle" label={'Adicionar\nPlanta'} onPress={() => router.push('/plant/new')} />
          {isCoordinator ? (
            <Shortcut icon="person-add" label={'Adicionar\nUsuário'} onPress={() => router.push('/user/new')} />
          ) : (
            <Shortcut icon="qr-code" label={'Escanear\nQR Code'} onPress={() => router.push('/scan')} />
          )}
        </View>
      </ScrollView>
    </AmbientBackground>
  );
}

function Shortcut({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable style={({ pressed }) => [styles.flex, { transform: [{ scale: pressed ? 0.97 : 1 }] }]} onPress={onPress} accessibilityRole="button">
      <GlassSurface radius={radius.lg} interactive style={styles.shortcut}>
        <View style={styles.shortcutIcon}>
          <Ionicons name={icon} size={28} color={brand.green} />
        </View>
        <Text style={[styles.shortcutLabel, { color: colors.textSecondary }]}>{label}</Text>
      </GlassSurface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 72 },
  hello: { fontFamily: fonts.semibold, fontSize: 15 },
  brandName: { fontFamily: fonts.semibold, fontSize: 20, color: brand.green },
  stats: { padding: spacing.xl, gap: spacing.lg },
  statsTop: { flexDirection: 'row', alignItems: 'flex-start' },
  plantBubble: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1 },
  statValue: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 30 },
  shortcuts: { flexDirection: 'row', gap: spacing.md },
  shortcut: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 96 },
  shortcutIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.8)', alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, flex: 1 },
});
