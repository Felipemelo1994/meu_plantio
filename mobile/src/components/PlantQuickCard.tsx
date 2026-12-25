import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { AppIcon } from './AppIcon';
import { FrostGlass, GlassButton } from './glass';
import { MiniCard } from './profile/ProfileView';
import { LeafStamp } from './LeafStamp';
import { statusMeta } from './ui';
import type { Plant } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

const DAY = 24 * 60 * 60 * 1000;
const SPRING = { damping: 28, stiffness: 260, overshootClamping: true };
const GAP = 15; // espaço entre o cartão e o vizinho, ao deslizar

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

const hasLocation = (p: Plant) => p.latitude != null && p.longitude != null;
const directions = (p: Plant) => {
  if (!hasLocation(p)) return;
  Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`).catch(() => {});
};

/**
 * Cartão rápido da planta tocada no mapa da tela principal: foto, espécie, quem plantou, status, ciclo de
 * adubamento e os botões "Como chegar" e "Ver detalhes". Sobe de baixo; arrastar para baixo fecha. Para os lados
 * funciona como um carrossel: o cartão da planta vizinha vem junto, ao lado (esquerda: a seguinte; direita: a anterior).
 *
 * Cada planta tem o próprio cartão (a foto não recarrega) e fica ao lado da atual pela posição na lista. No fim do
 * deslize, a troca de qual é a atual e a volta da fileira acontecem juntas, na thread de animação, no mesmo quadro:
 * nada muda de lugar na tela (a troca não pisca).
 */
export function PlantQuickCard({
  plant,
  list,
  bottom,
  onClose,
  onOpen,
  onHeight,
  onSwipe,
}: {
  plant: Plant;
  /** Sequência que dá para percorrer deslizando (as plantas do mapa, na ordem da lista). */
  list?: Plant[];
  /** Distância até a base da tela (acima da barra de abas). */
  bottom: number;
  onClose: () => void;
  onOpen: () => void;
  onHeight?: (h: number) => void;
  /** Deslizou para os lados: 1 = planta seguinte, -1 = anterior. */
  onSwipe?: (dir: 1 | -1) => void;
}) {
  const styles = useStyles(makeStyles);
  const { width } = useWindowDimensions();
  const step = width - spacing.md * 2 + GAP; // largura do cartão + espaço até o vizinho
  const index = list ? list.findIndex((p) => p.id === plant.id) : -1;
  const prev = index > 0 ? list![index - 1] : null;
  const next = index >= 0 ? (list![index + 1] ?? null) : null;
  const at = Math.max(0, index); // fora da lista: só o cartão dela, na posição 0
  const hasPrev = !!prev && !!onSwipe;
  const hasNext = !!next && !!onSwipe;
  // Os gestos rodam fora do JS: o que dá para fazer fica em valores compartilhados
  const canPrev = useSharedValue(hasPrev);
  const canNext = useSharedValue(hasNext);
  useEffect(() => {
    canPrev.set(hasPrev);
    canNext.set(hasNext);
  }, [hasPrev, hasNext, canPrev, canNext]);
  // O gesto roda fora do JS e não deve ser refeito a cada redesenho (refazer no meio de um arrasto perde o
  // "soltar" e o cartão fica parado no meio do caminho): por isso as ações do pai passam por uma ref
  const actions = useRef({ onSwipe, onClose });
  useEffect(() => {
    actions.current = { onSwipe, onClose };
  });
  const swipe = useCallback((dir: 1 | -1) => actions.current.onSwipe?.(dir), []);
  const close = useCallback(() => actions.current.onClose(), []);

  // Arrastar para baixo fecha; para os lados, troca de planta (o eixo é decidido no começo do arrasto)
  const drag = useSharedValue(0);
  const dragX = useSharedValue(0); // deslocamento da fileira em relação à planta atual
  const startX = useSharedValue(0); // onde a fileira estava quando o dedo encostou
  const slide = useSharedValue(0); // a vizinha indo para o centro, depois de soltar
  const atSV = useSharedValue(at); // posição da planta atual (os cartões se posicionam em relação a ela)
  const stepSV = useSharedValue(step);
  const axis = useSharedValue(0); // 0 = ainda não decidido, 1 = lados, 2 = vertical
  // Planta trocada por fora (toque no mapa ou na lista): a fileira passa a girar em torno dela. Depois de
  // deslizar, a thread de animação já fez isso e aqui não muda nada.
  useLayoutEffect(() => {
    atSV.set(at);
    stepSV.set(step);
  }, [at, step, atSV, stepSV]);

  const config = useMemo(
    () => ({
      activeOffsetY: 8,
      activeOffsetX: [-12, 12] as [number, number],
      onActivate: () => {
        'worklet';
        axis.set(0);
        // Pegou o cartão andando (ou fora do lugar): continua dali, sem pular
        cancelAnimation(slide);
        cancelAnimation(dragX);
        startX.set(slide.value + dragX.value);
        slide.set(0);
        dragX.set(startX.value);
      },
      onUpdate: (e: { translationX: number; translationY: number }) => {
        'worklet';
        // O eixo sai do primeiro movimento de verdade (os primeiros eventos podem vir com o deslocamento zerado)
        if (axis.value === 0) {
          const ax = Math.abs(e.translationX);
          const ay = Math.abs(e.translationY);
          if (Math.max(ax, ay) < 4) return;
          axis.set(ax > ay ? 1 : 2);
        }
        if (axis.value === 1) {
          const x = startX.value + e.translationX;
          // Sem planta para aquele lado, o cartão resiste (como um elástico)
          dragX.set((x < 0 ? canNext.value : canPrev.value) ? x : x * 0.15);
          return;
        }
        drag.set(e.translationY > 0 ? e.translationY : e.translationY * 0.12);
      },
      onDeactivate: (e: { translationY: number; velocityX: number; velocityY: number }) => {
        'worklet';
        if (axis.value !== 2) {
          const x = dragX.value;
          const dir = x < 0 ? 1 : -1;
          const can = dir === 1 ? canNext.value : canPrev.value;
          if (can && (Math.abs(x) > 80 || Math.abs(e.velocityX) > 600)) {
            // A vizinha desliza até o centro; só então ela vira a planta atual
            slide.set(x);
            dragX.set(0);
            slide.set(
              withTiming(-dir * stepSV.value, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => {
                'worklet';
                if (!done) return;
                // A vizinha virou a atual: no mesmo quadro, a fileira volta e os cartões se reposicionam
                atSV.set(atSV.value + dir);
                slide.set(0);
                scheduleOnRN(swipe, dir);
              }),
            );
          } else dragX.set(withSpring(0, SPRING));
          if (axis.value === 1) return;
        }
        if (e.translationY > 70 || e.velocityY > 800) scheduleOnRN(close);
        else drag.set(withSpring(0, SPRING));
      },
    }),
    [axis, slide, dragX, startX, drag, atSV, stepSV, canNext, canPrev, swipe, close],
  );
  const pan = usePanGesture(config);
  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value + dragX.value }, { translateY: drag.value }] }));
  // Cartões montados: a atual e as vizinhas, cada um na sua posição da fileira
  const shown = [
    prev ? { p: prev, i: at - 1 } : null,
    { p: plant, i: at },
    next ? { p: next, i: at + 1 } : null,
  ].filter((x): x is { p: Plant; i: number } => !!x);

  return (
    <Animated.View
      // Sobe deslizando e desacelera até parar, sem quicar
      entering={SlideInDown.duration(380).easing(Easing.out(Easing.cubic))}
      exiting={SlideOutDown.duration(220)}
      style={[styles.wrap, { bottom }]}
      onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)}
    >
      <GestureDetector gesture={pan}>
        <Animated.View
          style={rowStyle}
          // Leitor de tela: deslizar para cima/baixo troca de planta
          accessibilityActions={[
            ...(hasNext ? [{ name: 'increment', label: 'Próxima planta' }] : []),
            ...(hasPrev ? [{ name: 'decrement', label: 'Planta anterior' }] : []),
          ]}
          onAccessibilityAction={(e) => swipe(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          {/* A atual fica no fluxo (dá a altura); as vizinhas, por cima e fora da tela até o arrasto, são só
              aparência (os toques ficam no cartão do centro) */}
          {shown.map(({ p, i }) => {
            const current = p.id === plant.id;
            return (
              <Slot key={p.id} i={i} at={atSV} step={stepSV} current={current} width={step - GAP}>
                <CardFace plant={p} onClose={current ? onClose : undefined} onOpen={current ? onOpen : undefined} />
              </Slot>
            );
          })}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

/** Lugar de um cartão na fileira: ao lado da planta atual, conforme a distância entre as posições na lista. */
function Slot({
  i,
  at,
  step,
  current,
  width,
  children,
}: {
  i: number;
  at: SharedValue<number>;
  step: SharedValue<number>;
  current: boolean;
  width: number;
  children: ReactNode;
}) {
  const styles = useStyles(makeStyles);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: (i - at.value) * step.value }] }));
  return (
    <Animated.View pointerEvents={current ? 'auto' : 'none'} style={[!current && styles.side, { width }, style]}>
      {children}
    </Animated.View>
  );
}

/** O cartão em si. Sem `onClose`/`onOpen` é só aparência (o vizinho que aparece ao deslizar). */
function CardFace({ plant, onClose, onOpen }: { plant: Plant; onClose?: () => void; onOpen?: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const status = statusMeta[plant.fertilizationStatus];
  const c = cycle(plant);
  const located = hasLocation(plant);
  const go = () => directions(plant);

  return (
    <View style={styles.card}>
      {/* O mesmo vidro fosco dos painéis: o mapa aparece só em manchas de cor, sem competir com o texto */}
      <FrostGlass radius={28} />
      <View style={styles.grabber} />

      {/* Topo como no perfil: foto redonda no anel, nome, quem plantou e os itens com ícone (status e data) */}
      <View style={styles.head}>
        <View style={styles.ring}>
          {plant.photoUrl ? (
            <Image source={{ uri: plant.photoUrl }} style={styles.photo} />
          ) : (
            <View style={[styles.photo, styles.photoEmpty]}>
              <LeafStamp size={30} color={colors.accentInk} />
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
              <AppIcon name="calendar" size={13} color={brand.warning} />
              <Text style={styles.metaText}>{formatDate(plant.plantedAt, '/')}</Text>
            </View>
          </View>
        </View>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar" style={styles.close}>
          <AppIcon name="close" size={18} color={colors.ink(0.85)} />
        </Pressable>
      </View>

      {/* Ciclo de adubamento em blocos, como "Últimas 8 semanas" no perfil, e a barra do ciclo */}
      <View style={styles.cycle}>
        <View style={styles.cards}>
          <MiniCard label="Próximo" value={c ? formatDate(c.next, '/') : 'Adubar'} />
          <View style={[styles.mini, styles.flex]}>
            <Text style={styles.miniLabel}>Faltam</Text>
            <Text style={[styles.miniValue, { color: colors.vivid(status.color) }]} numberOfLines={2}>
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
        <Pressable onPress={go} disabled={!located} accessibilityRole="link" accessibilityLabel="Como chegar">
          <View style={styles.address}>
            <View style={styles.addressIcon}>
              <AppIcon name="location" size={16} color={brand.danger} />
            </View>
            <Text style={styles.addressText} numberOfLines={2}>
              {plant.address}
            </Text>
          </View>
        </Pressable>
      ) : null}

      <View style={styles.actions}>
        {located ? (
          <GlassButton
            style={styles.flex}
            variant="secondary"
            size="sm"
            title="Como chegar"
            icon={<AppIcon name="navigate-outline" size={17} color={colors.text} />}
            onPress={go}
          />
        ) : null}
        <GlassButton
          style={styles.flex}
          size="sm"
          title="Ver detalhes"
          icon={<AppIcon name="arrow-forward" size={17} color={colors.onAccent} />}
          onPress={() => onOpen?.()}
        />
      </View>
    </View>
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
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md },
  side: { position: 'absolute', left: 0, bottom: 0 },
  card: {
    borderRadius: 28,
    padding: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.16),
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.ink(0.25) },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Anel claro em volta da foto, como no perfil
  ring: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.base,
    borderWidth: 2,
    borderColor: colors.ink(0.35),
  },
  photo: { width: 68, height: 68, borderRadius: 34 },
  photoEmpty: { backgroundColor: 'rgba(35,167,99,0.18)', alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26 },
  sub: { color: colors.ink(0.6), fontFamily: fonts.regular, fontSize: 13 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 2, marginTop: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: colors.ink(0.85), fontFamily: fonts.medium, fontSize: 12 },
  close: { ...tile(colors), width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  cycle: { gap: spacing.sm },
  cards: { flexDirection: 'row', gap: spacing.sm },
  mini: { ...tile(colors), minHeight: 78, padding: spacing.md, gap: 4 },
  miniLabel: { color: colors.ink(0.55), fontFamily: fonts.medium, fontSize: 11 },
  miniValue: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.ink(0.1), overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  address: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, paddingRight: spacing.md },
  addressIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,111,111,0.15)',
  },
  addressText: { flex: 1, color: colors.ink(0.85), fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
