import { useEffect, useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { GlassSurface, PressableScale } from '@/components/glass';
import { plantPoints, PlantsOverviewMap } from '@/components/PlantLocationMap';
import { RoundButton, SheetScreen } from '@/components/sheet';
import { ActionTile, Avatar, IconCircle, ListRow, SectionHeader, StatusBadge } from '@/components/ui';
import { api, type Dashboard, type Plant } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatPercent } from '@/lib/format';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

const logo = require('../../../../assets/images/logo.png');

/** Home: mapa com as plantas do núcleo no topo, número de espécies em destaque e o resto num cartão. */
export default function HomeScreen() {
  const { user, isCoordinator } = useAuth();
  const { colors } = useTheme();
  const { data, refreshing, reload, error } = useFocusQuery(async () => {
    const [dashboard, plants] = await Promise.all([api.dashboard(), api.plants()]);
    return { dashboard, plants, recent: plants.slice(0, 4) };
  });
  const dash = data?.dashboard;
  const points = useMemo(() => plantPoints(data?.plants ?? []), [data?.plants]);

  return (
    <SheetScreen
      withTabBar
      back={false}
      heroHeight={0.5}
      title="Meu Plantio"
      refreshing={refreshing}
      onRefresh={reload}
      hero={<PlantsOverviewMap points={points} />}
      left={
        <RoundButton label="Meu Plantio" onPress={() => router.push('/plants')}>
          <Image source={logo} style={styles.logo} />
        </RoundButton>
      }
      right={
        <>
          <RoundButton icon="search" label="Buscar plantas" onPress={() => router.push('/plants')} />
          <PressableScale onPress={() => router.push('/profile')} scaleTo={0.9} accessibilityRole="button" accessibilityLabel="Ver perfil">
            <Avatar name={user?.name ?? ''} uri={user?.avatarUrl} size={46} />
          </PressableScale>
        </>
      }
      heroContent={
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>
            Olá, {user?.name?.split(' ')[0]} · Núcleo {user?.nucleo.name}
          </Text>
          <View style={styles.heroRow}>
            <CountUp value={dash?.speciesCount ?? 0} />
            <Text style={styles.heroUnit}>espécies</Text>
          </View>
          <View style={styles.heroPill}>
            <Ionicons name="location" size={13} color={brand.accentBright} />
            <Text style={styles.heroPillText}>{dash?.totalPlants ?? 0} plantas ativas no mapa</Text>
          </View>
        </View>
      }
    >
      {/* Atalhos */}
      <View style={styles.tiles}>
        <ActionTile icon="add" label="Adicionar" onPress={() => router.push('/plant/new')} />
        <ActionTile icon="leaf-outline" label="Plantas" onPress={() => router.push('/plants')} />
        <ActionTile icon="qr-code-outline" label="Escanear" onPress={() => router.push('/scan')} />
        {isCoordinator ? (
          <ActionTile icon="person-add-outline" label="Novo usuário" onPress={() => router.push('/user/new')} />
        ) : (
          <ActionTile icon="people-outline" label="Usuários" onPress={() => router.push('/users')} />
        )}
      </View>

      {/* Status de adubamento */}
      <View>
        <StatusCard dash={dash} />
        {error ? <Text style={[t.caption, styles.error]}>{error}</Text> : null}
      </View>

      {/* Plantas recentes */}
      <View style={styles.block}>
        <SectionHeader title="Plantas recentes" action="Ver todas" onAction={() => router.push('/plants')} />
        {(data?.recent ?? []).map((p, i) => (
          <RecentPlant key={p.id} plant={p} separator={i > 0} />
        ))}
        {data && !data.recent.length ? <Text style={[t.body, { color: colors.textMuted }]}>Nenhuma planta cadastrada ainda.</Text> : null}
      </View>
    </SheetScreen>
  );
}

/** Número que "conta" até o valor ao carregar. */
function CountUp({ value }: { value: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(150, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [value, progress]);
  const style = useAnimatedStyle(() => ({ opacity: 0.3 + progress.value * 0.7, transform: [{ translateY: (1 - progress.value) * 10 }] }));
  return <Animated.Text style={[styles.heroValue, style]}>{value}</Animated.Text>;
}

function StatusCard({ dash }: { dash?: Dashboard }) {
  const { colors } = useTheme();
  const stats = [
    { label: 'Adubadas', value: dash?.fertilized.percent ?? 0, color: brand.greenLight },
    { label: 'Próximas', value: dash?.near.percent ?? 0, color: brand.warning },
    { label: 'Não adubadas', value: dash?.notFertilized.percent ?? 0, color: brand.danger },
  ];
  return (
    <PressableScale onPress={() => router.push('/plants')} scaleTo={0.98} accessibilityRole="button" accessibilityLabel="Ver plantas">
      <GlassSurface radius={radius.lg} style={styles.statusCard}>
        <View style={styles.statusHead}>
          <Text style={[t.heading, { color: colors.text }]}>Adubamento</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
        <View style={styles.bar}>
          {stats.map((s, i) => (
            <Segment key={s.label} percent={s.value} color={s.color} delay={250 + i * 120} />
          ))}
        </View>
        <View style={styles.statsRow}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <View style={styles.statLabelRow}>
                <View style={[styles.dot, { backgroundColor: s.color }]} />
                <Text style={[t.caption, { color: colors.textMuted }]} numberOfLines={1}>
                  {s.label}
                </Text>
              </View>
              <Text style={[styles.statValue, { color: colors.text }]}>{formatPercent(s.value)}</Text>
            </View>
          ))}
        </View>
      </GlassSurface>
    </PressableScale>
  );
}

/** Pedaço da barra segmentada que cresce até a porcentagem. */
function Segment({ percent, color, delay }: { percent: number; color: string; delay: number }) {
  const grow = useSharedValue(0);
  useEffect(() => {
    grow.value = 0;
    grow.value = withDelay(delay, withTiming(percent, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [percent, delay, grow]);
  const style = useAnimatedStyle(() => ({ flexGrow: Math.max(grow.value, 0.001) }));
  if (percent <= 0) return null;
  return <Animated.View style={[styles.segment, { backgroundColor: color }, style]} />;
}

function RecentPlant({ plant, separator }: { plant: Plant; separator?: boolean }) {
  const { colors } = useTheme();
  return (
    <ListRow
      separator={separator}
      title={plant.species}
      subtitle={plant.planterName}
      onPress={() => router.push({ pathname: '/plant/[id]', params: { id: plant.id } })}
      leading={plant.photoUrl ? <Image source={{ uri: plant.photoUrl }} style={styles.thumb} /> : <IconCircle icon="leaf" color={brand.accent} />}
      trailing={
        <View style={styles.trailing}>
          <StatusBadge status={plant.fertilizationStatus} compact />
          <Text style={[t.caption, { color: colors.textMuted }]}>{formatDate(plant.plantedAt)}</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  logo: { width: 30, height: 30, resizeMode: 'contain' },
  block: { gap: spacing.xs },
  hero: { alignItems: 'center', gap: 2 },
  heroLabel: { fontFamily: fonts.medium, fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  heroPill: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, backgroundColor: 'rgba(5,12,8,0.7)', borderWidth: 1, borderColor: 'rgba(120,230,160,0.25)' },
  heroPillText: { color: '#fff', fontFamily: fonts.medium, fontSize: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  heroValue: { fontFamily: fonts.semibold, fontSize: 56, lineHeight: 66, color: '#fff', letterSpacing: -1 },
  heroUnit: { fontFamily: fonts.medium, fontSize: 18, color: 'rgba(255,255,255,0.8)' },
  tiles: { flexDirection: 'row', gap: spacing.sm },
  statusCard: { padding: spacing.lg, gap: spacing.md },
  statusHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 3, backgroundColor: 'rgba(255,255,255,0.06)' },
  segment: { height: '100%', borderRadius: 4, flexBasis: 0 },
  statsRow: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, gap: 2 },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statValue: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  thumb: { width: 44, height: 44, borderRadius: 22 },
  trailing: { alignItems: 'flex-end', gap: 4 },
  error: { color: brand.danger, marginTop: spacing.sm },
});
