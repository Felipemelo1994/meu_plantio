import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { NoBackgroundBlur, useRootBlurTarget } from './BlurTargets';
import { GlassLayer } from './GlassLayer';
import { NATIVE_LIQUID_GLASS } from './GlassSurface';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, motion, spacing, type as t } from '@/theme/tokens';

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
}

const SHEET_RADIUS = 28;
const SIDE = 8; // folga da folha para as bordas da tela
const DISMISS_DISTANCE = 110; // arrastar mais que isso para baixo fecha
const DISMISS_VELOCITY = 900; // ou soltar com essa velocidade para baixo

/**
 * Modal em folha no estilo do perfil: vidro verde-escuro translúcido (desfoca a tela por trás, como a barra de
 * abas) com borda fina, alça no topo, ícone colorido num círculo e título à esquerda, e o botão de fechar em bloco
 * à direita. Sobe de baixo com mola; arrastar a folha para baixo fecha.
 */
export function GlassModal({ visible, onClose, title, icon, iconColor = '#4BE38F', description, children, actions }: GlassModalProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // O vidro desfoca o app por trás (o mesmo desfoque dinâmico da barra de abas)
  const rootBlur = useRootBlurTarget();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const height = useSharedValue(600);
  // Monta o Modal assim que abrir; a desmontagem espera a animação de saída terminar
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      drag.set(0);
      progress.set(withSpring(1, motion.spring));
    } else {
      progress.set(
        withTiming(0, { duration: 240, easing: Easing.in(Easing.cubic) }, (done) => {
          if (done) scheduleOnRN(setMounted, false);
        }),
      );
    }
  }, [visible, progress, drag]);

  // Arrastar para baixo: a folha acompanha o dedo; para cima, resiste. Solta longe ou rápido: fecha.
  const pan = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      'worklet';
      drag.set(e.translationY > 0 ? e.translationY : e.translationY * 0.15);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        drag.set(withTiming(height.value + insets.bottom + 40, { duration: 200, easing: Easing.out(Easing.cubic) }));
        scheduleOnRN(onClose);
      } else {
        drag.set(withSpring(0, motion.spring));
      }
    },
  });

  const scrim = useAnimatedStyle(() => ({
    opacity: Math.min(progress.value, 1) * interpolate(drag.value, [0, height.value], [1, 0.25], 'clamp'),
  }));
  const card = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(progress.value, [0, 1], [height.value + insets.bottom + 40, 0]) + drag.value }],
  }));

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.flex}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <Animated.View style={[StyleSheet.absoluteFill, scrim]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar">
              {Platform.OS === 'ios' ? <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} /> : null}
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
            </Pressable>
          </Animated.View>
          <View style={[styles.flex, styles.wrap, { paddingBottom: Math.max(insets.bottom, SIDE) + SIDE }]} pointerEvents="box-none">
            <GestureDetector gesture={pan}>
              <Animated.View style={[styles.sheet, card]} onLayout={(e) => height.set(e.nativeEvent.layout.height)}>
                {NATIVE_LIQUID_GLASS ? (
                  <GlassView
                    glassEffectStyle="regular"
                    colorScheme="dark"
                    tintColor="rgba(10,26,17,0.6)"
                    style={[StyleSheet.absoluteFill, { borderRadius: SHEET_RADIUS }]}
                  />
                ) : (
                  <GlassLayer
                    key={rootBlur?.key}
                    radius={SHEET_RADIUS}
                    tone="frost"
                    // Vidro fosco nos tons do fundo dos painéis (verde bem escuro), translúcido o bastante para o
                    // desfoque aparecer e escuro o bastante para o texto ler bem sobre qualquer tela
                    fill={['rgba(14,32,22,0.55)', 'rgba(7,15,10,0.7)']}
                    blur={45}
                    blurTarget={rootBlur?.target}
                  />
                )}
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
                    <Ionicons name="close" size={19} color="rgba(255,255,255,0.85)" />
                  </Pressable>
                </View>
                <View style={styles.body}>
                  {description ? <Text style={[t.body, styles.desc]}>{description}</Text> : null}
                  {/* Os botões aqui ficam sobre o vidro do modal: não desfocam o fundo do app, só o tingido translúcido */}
                  <NoBackgroundBlur>
                    {children}
                    {actions ? <View style={styles.actions}>{actions}</View> : null}
                  </NoBackgroundBlur>
                </View>
              </Animated.View>
            </GestureDetector>
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { justifyContent: 'flex-end', paddingHorizontal: SIDE },
  sheet: {
    width: '100%',
    borderRadius: SHEET_RADIUS,
    borderCurve: 'continuous',
    paddingBottom: spacing.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 8, backgroundColor: 'rgba(255,255,255,0.3)' },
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
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  desc: { marginTop: -4, color: 'rgba(255,255,255,0.65)', fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
});
