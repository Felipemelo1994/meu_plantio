import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, SlideInDown, SlideOutDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from './AppIcon';
import { GlassButton } from './glass';
import { MiniCard } from './profile/ProfileView';
import { LeafStamp } from './LeafStamp';
import { statusMeta } from './ui';
import type { Plant } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { brand, fonts, spacing } from '@/theme/tokens';

const DAY = 24 * 60 * 60 * 1000;

/** Onde a planta está no ciclo de adubamento: do último adubo (ou do plantio) até o próximo. */
function cycle(plant: Plant) {
  if (!plant.nextFertilizationAt) return null;
  const start = new Date(plant.lastFertilizationAt ?? plant.plantedAt).getTime();
  const end = new Date(plant.nextFertilizationAt).getTime();
  const now = Date.now();
  const progress = end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 1;
  const days = Math.round((end - now) / DAY);
  const label =
    days > 1 ? `em ${days} dias` : days === 1 ? 'amanhã' : days === 0 ? 'hoje' : `atrasado há ${-days} ${days === -1 ? 'dia' : 'dias'}`;
  return { progress, label, next: plant.nextFertilizationAt };
}

/**
 * Cartão rápido da planta tocada no mapa da tela principal: foto, espécie, quem plantou, status, ciclo de
 * adubamento e os botões "Como chegar" e "Ver detalhes". Sobe de baixo; arrastar para baixo fecha.
 */
export function PlantQuickCard({
  plant,
  bottom,
  onClose,
  onOpen,
  onHeight,
}: {
  plant: Plant;
  /** Distância até a base da tela (acima da barra de abas). */
  bottom: number;
  onClose: () => void;
  onOpen: () => void;
  onHeight?: (h: number) => void;
}) {
  const status = statusMeta[plant.fertilizationStatus];
  const c = cycle(plant);
  const hasLocation = plant.latitude != null && plant.longitude != null;

  // Arrastar para baixo fecha
  const drag = useSharedValue(0);
  const pan = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      'worklet';
      drag.set(e.translationY > 0 ? e.translationY : e.translationY * 0.12);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 70 || e.velocityY > 800) scheduleOnRN(onClose);
      else drag.set(withSpring(0, { damping: 28, stiffness: 260, overshootClamping: true }));
    },
  });
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));

  const directions = () => {
    if (!hasLocation) return;
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${plant.latitude},${plant.longitude}`).catch(() => {});
  };

  return (
    <Animated.View
      // Sobe deslizando e desacelera até parar, sem quicar
      entering={SlideInDown.duration(380).easing(Easing.out(Easing.cubic))}
      exiting={SlideOutDown.duration(220)}
      style={[styles.wrap, { bottom }]}
      onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)}
    >
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.card, dragStyle]}>
          {/* Mesmo fundo dos painéis (opaco: os nomes do mapa não competem com o texto) */}
          <LinearGradient colors={['#0E2016', '#0B1A11', '#070F0A']} style={[StyleSheet.absoluteFill, styles.bg]} />
          <View style={styles.grabber} />

          {/* Topo como no perfil: foto redonda no anel, nome, quem plantou e os itens com ícone (status e data) */}
          <View style={styles.head}>
            <View style={styles.ring}>
              {plant.photoUrl ? (
                <Image source={{ uri: plant.photoUrl }} style={styles.photo} />
              ) : (
                <View style={[styles.photo, styles.photoEmpty]}>
                  <LeafStamp size={30} color={brand.accentBright} />
                </View>
              )}
            </View>
            <View style={styles.flex}>
              <Text style={styles.title} numberOfLines={1}>
                {plant.species}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                Plantada por {plant.planterName}
              </Text>
              <View style={styles.meta}>
                <View style={styles.metaItem}>
                  <AppIcon name={status.icon} size={14} color={status.color} />
                  <Text style={styles.metaText}>{status.label}</Text>
                </View>
                <View style={styles.metaItem}>
                  <Ionicons name="calendar" size={13} color={brand.warning} />
                  <Text style={styles.metaText}>{formatDate(plant.plantedAt, '/')}</Text>
                </View>
              </View>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar" style={styles.close}>
              <Ionicons name="close" size={18} color="rgba(255,255,255,0.85)" />
            </Pressable>
          </View>

          {/* Ciclo de adubamento em blocos, como "Últimas 8 semanas" no perfil, e a barra do ciclo */}
          <View style={styles.cycle}>
            <View style={styles.cards}>
              <MiniCard label="Próximo" value={c ? formatDate(c.next, '/') : 'Adubar'} />
              <View style={[styles.mini, styles.flex]}>
                <Text style={styles.miniLabel}>Faltam</Text>
                <Text style={[styles.miniValue, { color: status.color }]} numberOfLines={2}>
                  {c ? c.label : 'agora'}
                </Text>
              </View>
              <MiniCard label="Período" value={`${plant.fertilizationPeriodMonths} meses`} />
            </View>
            {c ? (
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.max(c.progress * 100, 4)}%`, backgroundColor: status.color }]} />
              </View>
            ) : null}
          </View>

          {plant.address ? (
            <Pressable onPress={directions} disabled={!hasLocation} accessibilityRole="link" accessibilityLabel="Como chegar">
              <View style={styles.address}>
                <View style={styles.addressIcon}>
                  <Ionicons name="location" size={16} color={brand.danger} />
                </View>
                <Text style={styles.addressText} numberOfLines={2}>
                  {plant.address}
                </Text>
              </View>
            </Pressable>
          ) : null}

          <View style={styles.actions}>
            {hasLocation ? (
              <GlassButton
                style={styles.flex}
                variant="secondary"
                size="sm"
                title="Como chegar"
                icon={<Ionicons name="navigate-outline" size={17} color="#fff" />}
                onPress={directions}
              />
            ) : null}
            <GlassButton
              style={styles.flex}
              size="sm"
              title="Ver detalhes"
              icon={<Ionicons name="arrow-forward" size={17} color="#fff" />}
              onPress={onOpen}
            />
          </View>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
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
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md },
  card: {
    borderRadius: 28,
    padding: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  bg: { borderRadius: 28 },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Anel claro em volta da foto, como no perfil
  ring: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B1A11',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  photo: { width: 68, height: 68, borderRadius: 34 },
  photoEmpty: { backgroundColor: 'rgba(35,167,99,0.18)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26 },
  sub: { color: 'rgba(255,255,255,0.6)', fontFamily: fonts.regular, fontSize: 13 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 2, marginTop: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.medium, fontSize: 12 },
  close: { ...TILE, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  cycle: { gap: spacing.sm },
  cards: { flexDirection: 'row', gap: spacing.sm },
  mini: { ...TILE, minHeight: 78, padding: spacing.md, gap: 4 },
  miniLabel: { color: 'rgba(255,255,255,0.55)', fontFamily: fonts.medium, fontSize: 11 },
  miniValue: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19 },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  address: { ...TILE, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, paddingRight: spacing.md },
  addressIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,111,111,0.15)',
  },
  addressText: { flex: 1, color: 'rgba(255,255,255,0.85)', fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
