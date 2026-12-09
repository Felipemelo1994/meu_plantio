import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { NoBackgroundBlur, useRootBlurTarget } from './BlurTargets';
import { GlassSurface } from './GlassSurface';
import { useTheme } from '@/theme/ThemeProvider';
import { motion, radius, spacing, type as t } from '@/theme/tokens';

export interface GlassModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children?: ReactNode;
  /** Botões no rodapé, lado a lado (ex.: Cancelar / Salvar). */
  actions?: ReactNode;
  /** "sheet" sobe da parte de baixo, "dialog" aparece no centro. */
  presentation?: 'dialog' | 'sheet';
}

/** Modal de vidro: o fundo escurece, o cartão desfoca a tela por trás e entra e sai com mola (sem cortes bruscos). */
export function GlassModal({ visible, onClose, title, description, children, actions, presentation = 'dialog' }: GlassModalProps) {
  const { colors } = useTheme();
  // O cartão desfoca a tela por trás (Liquid Glass), como a barra de abas
  const rootBlur = useRootBlurTarget();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const isSheet = presentation === 'sheet';
  // Monta o Modal assim que abrir; a desmontagem espera a animação de saída terminar
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      progress.value = withSpring(1, motion.spring);
    } else {
      progress.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => {
        if (done) scheduleOnRN(setMounted, false);
      });
    }
  }, [visible, progress]);

  const scrim = useAnimatedStyle(() => ({ opacity: Math.min(progress.value, 1) }));
  const card = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.6], [0, 1], 'clamp'),
    transform: isSheet
      ? [{ translateY: interpolate(progress.value, [0, 1], [320, 0]) }]
      : [{ scale: interpolate(progress.value, [0, 1], [0.88, 1]) }, { translateY: interpolate(progress.value, [0, 1], [24, 0]) }],
  }));

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <Animated.View style={[StyleSheet.absoluteFill, scrim]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar">
            {Platform.OS === 'ios' ? <BlurView intensity={25} tint="dark" style={StyleSheet.absoluteFill} /> : null}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
          </Pressable>
        </Animated.View>
        <View style={[styles.flex, isSheet ? styles.sheetWrap : styles.dialogWrap]} pointerEvents="box-none">
          <Animated.View style={[styles.cardWrap, card]}>
            <GlassSurface
              strong
              blurTarget={rootBlur?.target}
              blurKey={rootBlur?.key}
              radius={isSheet ? radius.xl : radius.lg + 4}
              style={styles.card}
            >
              {isSheet ? <View style={[styles.grabber, { backgroundColor: 'rgba(255,255,255,0.18)' }]} /> : null}
              {title ? <Text style={[t.title, { color: colors.text }]}>{title}</Text> : null}
              {description ? <Text style={[t.body, styles.desc, { color: colors.textSecondary }]}>{description}</Text> : null}
              {/* Os botões aqui ficam sobre o vidro do modal: não desfocam o fundo do app, só o tingido translúcido */}
              <NoBackgroundBlur>
                {children}
                {actions ? <View style={styles.actions}>{actions}</View> : null}
              </NoBackgroundBlur>
            </GlassSurface>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dialogWrap: { justifyContent: 'center', paddingHorizontal: spacing.xl },
  sheetWrap: { justifyContent: 'flex-end', padding: spacing.md, paddingBottom: spacing.xl },
  cardWrap: { width: '100%' },
  card: { padding: spacing.xl, gap: spacing.md },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: -6 },
  desc: { marginTop: -4 },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
});
