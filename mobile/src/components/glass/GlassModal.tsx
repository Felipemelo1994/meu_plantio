import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView, ScrollView, usePanGesture, type PanGesture } from 'react-native-gesture-handler';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { NoBackgroundBlur, useRootBlurTarget } from './BlurTargets';
import { FrostBackdrop, FrostGlass } from './FrostGlass';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { useBottomInset } from '@/lib/insets';
import { useTheme, useStyles } from '@/theme/ThemeProvider';
import { fonts, motion, spacing, type as t, type Palette } from '@/theme/tokens';

export interface GlassModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Ícone colorido num círculo ao lado do título, como nos blocos do perfil. */
  icon?: AppIconName;
  iconColor?: string;
  description?: string;
  children?: ReactNode;
  /** Botões no rodapé, lado a lado (ex.: Cancelar / Salvar). */
  actions?: ReactNode;
  /** Mantido por compatibilidade: todos os modais agora são folhas que sobem de baixo. */
  presentation?: 'dialog' | 'sheet';
  /**
   * O conteúdo rola dentro da folha quando ela não cabe na tela (ex.: um formulário com o teclado aberto); os
   * botões de `actions` ficam fixos embaixo, sempre à vista. Desligue quando o conteúdo já tem a própria lista
   * rolável (`GlassModalScroll`): é ela que encolhe.
   */
  scroll?: boolean;
}

const SHEET_RADIUS = 28;
const SIDE = 8; // folga da folha para as bordas da tela
const DISMISS_DISTANCE = 110; // arrastar mais que isso para baixo fecha
const DISMISS_VELOCITY = 900; // ou soltar com essa velocidade para baixo

/** Liga as listas de dentro do modal ao gesto de arrastar a folha (ver `GlassModalScroll`). */
const ScrollLink = createContext<{ pan: PanGesture; atTop: SharedValue<number> } | null>(null);

/**
 * Lista rolável dentro de um `GlassModal`. Arrastar para baixo rola a lista para cima; só quando ela chega ao
 * começo é que o mesmo arrasto passa a puxar a folha para fechar (sem isso, rolar para cima fechava o modal).
 */
export function GlassModalScroll({ onScroll, ...props }: ScrollViewProps) {
  const link = useContext(ScrollLink);
  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    link?.atTop.set(e.nativeEvent.contentOffset.y <= 1 ? 1 : 0);
    onScroll?.(e);
  };
  return (
    <ScrollView
      {...props}
      simultaneousWith={link?.pan}
      onScroll={handleScroll}
      scrollEventThrottle={16}
      overScrollMode="never"
      bounces={false}
    />
  );
}

/**
 * Modal em folha no estilo do perfil: vidro verde-escuro translúcido (desfoca a tela por trás, como a barra de
 * abas) com borda fina, alça no topo, ícone colorido num círculo e título à esquerda, e o botão de fechar em bloco
 * à direita. Sobe de baixo com mola; arrastar a folha para baixo fecha.
 */
export function GlassModal({
  visible,
  onClose,
  title,
  icon,
  iconColor = '#4BE38F',
  description,
  children,
  actions,
  scroll = true,
}: GlassModalProps) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // O vidro desfoca o app por trás (o mesmo desfoque dinâmico da barra de abas)
  const rootBlur = useRootBlurTarget();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const height = useSharedValue(600);
  const atTop = useSharedValue(1); // a lista de dentro (se houver) está no começo
  const base = useSharedValue(0); // posição do dedo quando a lista chegou ao começo
  // O gesto não deve ser refeito a cada redesenho: o fechar do pai passa por uma ref
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const close = useMemo(() => () => closeRef.current(), []);
  // Margem da barra de navegação, sem contar o teclado (ele é tratado à parte, em `lift`)
  const bottomInset = useBottomInset();
  // Altura do teclado, quadro a quadro (negativa: é quanto ele sobe a partir da base da tela)
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  // Monta o Modal assim que abrir; a desmontagem espera a animação de saída terminar
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      drag.set(0);
      atTop.set(1);
      progress.set(withSpring(1, motion.spring));
    } else {
      progress.set(
        withTiming(0, { duration: 240, easing: Easing.in(Easing.cubic) }, (done) => {
          if (done) scheduleOnRN(setMounted, false);
        }),
      );
    }
  }, [visible, progress, drag, atTop]);

  // Arrastar para baixo: a folha acompanha o dedo; para cima, resiste. Solta longe ou rápido: fecha. Com uma lista
  // dentro rolada para baixo, o arrasto primeiro rola a lista; a folha só desce depois que ela chega ao começo.
  const config = useMemo(
    () => ({
      activeOffsetY: 8,
      failOffsetX: [-24, 24] as [number, number],
      onActivate: () => {
        'worklet';
        base.set(0);
      },
      onUpdate: (e: { translationY: number }) => {
        'worklet';
        if (!atTop.value) {
          base.set(e.translationY);
          return;
        }
        const d = e.translationY - base.value;
        drag.set(d > 0 ? d : d * 0.15);
      },
      onDeactivate: (e: { velocityY: number }) => {
        'worklet';
        // A velocidade só conta se a folha já estava descendo (não quando o arrasto só rolava a lista)
        if (drag.value > DISMISS_DISTANCE || (e.velocityY > DISMISS_VELOCITY && drag.value > 24)) {
          drag.set(withTiming(height.value + bottomInset + 40, { duration: 200, easing: Easing.out(Easing.cubic) }));
          scheduleOnRN(close);
        } else {
          drag.set(withSpring(0, motion.spring));
        }
      },
    }),
    [atTop, base, drag, height, bottomInset, close],
  );
  const pan = usePanGesture(config);
  const link = useMemo(() => ({ pan, atTop }), [pan, atTop]);

  const scrim = useAnimatedStyle(() => ({
    opacity: Math.min(progress.value, 1) * interpolate(drag.value, [0, height.value], [1, 0.25], 'clamp'),
  }));
  const card = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(progress.value, [0, 1], [height.value + insets.bottom + 40, 0]) + drag.value }],
  }));
  // A folha fica sempre logo acima do teclado aberto. No Android, de ponta a ponta, a janela do modal não encolhe
  // quando o teclado abre: sem isto, ele cobria os campos da folha.
  const restBottom = Math.max(bottomInset, SIDE) + SIDE;
  const lift = useAnimatedStyle(() => ({ paddingBottom: Math.max(restBottom, Math.abs(keyboard.value) + SIDE) }));

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.flex}>
        {/* Véu: a tela de trás desfocada em manchas de cor e um pouco escurecida; tocar nele fecha */}
        <Animated.View style={[StyleSheet.absoluteFill, scrim]}>
          <FrostBackdrop target={rootBlur ?? null} />
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar">
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: Platform.OS === 'ios' || rootBlur ? colors.scrimSoft : colors.scrim },
              ]}
            />
          </Pressable>
        </Animated.View>
        {/* Embaixo, a folha; em cima, a margem da barra de status: com o teclado aberto, uma folha alta encolhe
            (o conteúdo rolável dela rola) em vez de passar do topo da tela */}
        <Animated.View style={[styles.flex, styles.wrap, { paddingTop: insets.top + SIDE }, lift]} pointerEvents="box-none">
          <GestureDetector gesture={pan}>
            <Animated.View style={[styles.sheet, card]} onLayout={(e) => height.set(e.nativeEvent.layout.height)}>
              {/* O mesmo vidro da barra de abas: fosco e translúcido, com a tela de trás desfocada */}
              <FrostGlass radius={SHEET_RADIUS} target={rootBlur ?? null} />
              <View style={styles.grabber} />
              <View style={styles.header}>
                {icon ? (
                  <View style={[styles.icon, { backgroundColor: `${iconColor}22` }]}>
                    <AppIcon name={icon} size={19} color={iconColor} />
                  </View>
                ) : null}
                <View style={styles.flex}>
                  {title ? (
                    <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
                      {title}
                    </Text>
                  ) : null}
                </View>
                <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar" style={styles.close}>
                  <AppIcon name="close" size={19} color={colors.ink(0.85)} />
                </Pressable>
              </View>
              <View style={styles.body}>
                {description ? <Text style={[t.body, styles.desc]}>{description}</Text> : null}
                {/* Os botões aqui ficam sobre o vidro do modal: não desfocam o fundo do app, só o tingido translúcido */}
                <NoBackgroundBlur>
                  <ScrollLink.Provider value={link}>
                    {scroll && children ? (
                      <GlassModalScroll
                        style={styles.content}
                        contentContainerStyle={styles.contentInner}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                      >
                        {children}
                      </GlassModalScroll>
                    ) : (
                      children
                    )}
                  </ScrollLink.Provider>
                  {actions ? <View style={styles.actions}>{actions}</View> : null}
                </NoBackgroundBlur>
              </View>
            </Animated.View>
          </GestureDetector>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  wrap: { justifyContent: 'flex-end', paddingHorizontal: SIDE },
  sheet: {
    width: '100%',
    maxHeight: '100%',
    borderRadius: SHEET_RADIUS,
    borderCurve: 'continuous',
    paddingBottom: spacing.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.16),
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 8, backgroundColor: colors.ink(0.3) },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.lg,
    paddingTop: spacing.sm,
  },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 27 },
  // Botão de fechar em bloco escuro com borda fina, como os do perfil
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink(0.06),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.14),
  },
  body: { flexShrink: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  desc: { marginTop: -4, color: colors.ink(0.65), fontSize: 13, lineHeight: 19 },
  // Do tamanho do conteúdo; com pouco espaço (teclado aberto), encolhe e rola
  content: { flexGrow: 0, flexShrink: 1 },
  contentInner: { gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
});
