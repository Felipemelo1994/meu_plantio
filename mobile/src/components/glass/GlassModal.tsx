import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassSurface } from './GlassSurface';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, spacing, type as t } from '@/theme/tokens';

export interface GlassModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children?: ReactNode;
  /** Botões no rodapé, lado a lado (ex.: Cancelar / Salvar), como no Figma. */
  actions?: ReactNode;
  /** "sheet" sobe da parte de baixo, "dialog" aparece no centro. */
  presentation?: 'dialog' | 'sheet';
}

/** Modal de vidro: o conteúdo atrás fica desfocado e o cartão "flutua" com mola. */
export function GlassModal({ visible, onClose, title, description, children, actions, presentation = 'dialog' }: GlassModalProps) {
  const { colors, scheme } = useTheme();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      progress.setValue(0);
      Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 7 }).start();
    }
  }, [visible, progress]);

  const isSheet = presentation === 'sheet';
  const cardAnim = {
    opacity: progress,
    transform: isSheet
      ? [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }]
      : [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }],
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar">
          {Platform.OS === 'ios' ? (
            <BlurView intensity={18} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          ) : null}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
        </Pressable>
        <View style={[styles.flex, isSheet ? styles.sheetWrap : styles.dialogWrap]} pointerEvents="box-none">
          <Animated.View style={[styles.cardWrap, isSheet && styles.sheetCard, cardAnim]}>
            <GlassSurface strong radius={isSheet ? radius.xl : radius.lg + 4} style={styles.card}>
              {isSheet ? <View style={[styles.grabber, { backgroundColor: colors.hairline }]} /> : null}
              {title ? <Text style={[t.title, { color: colors.text }]}>{title}</Text> : null}
              {description ? <Text style={[t.body, styles.desc, { color: colors.textSecondary }]}>{description}</Text> : null}
              {children}
              {actions ? <View style={styles.actions}>{actions}</View> : null}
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
  sheetWrap: { justifyContent: 'flex-end', padding: spacing.md },
  cardWrap: { width: '100%' },
  sheetCard: { paddingBottom: spacing.lg },
  card: { padding: spacing.xl, gap: spacing.md },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: -8 },
  desc: { marginTop: -4 },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
});
