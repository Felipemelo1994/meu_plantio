import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassLayer } from './GlassLayer';
import { PressableScale } from './PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing, type as t } from '@/theme/tokens';

/** Botão de ícone em círculo de vidro Liquid Glass (voltar, buscar, mais opções…). */
export function IconButton({
  icon,
  onPress,
  label,
  color,
  size = 40,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} scaleTo={0.88}>
      <View style={[styles.iconBtn, { width: size, height: size, borderRadius: size / 2 }]}>
        <GlassLayer radius={size / 2} blur={30} />
        <Ionicons name={icon} size={size * 0.5} color={color ?? colors.text} />
      </View>
    </PressableScale>
  );
}

/** Cabeçalho limpo: voltar à esquerda, título centralizado e ação opcional à direita. */
export function GlassHeader({ title, back = true, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(350)} style={[styles.wrap, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.side}>
        {back ? (
          <IconButton icon="chevron-back" label="Voltar" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        ) : null}
      </View>
      <Text numberOfLines={1} style={[t.title, styles.title, { color: colors.text }]}>
        {title}
      </Text>
      <View style={[styles.side, styles.right]}>{right}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, zIndex: 10 },
  side: { width: 88, flexDirection: 'row' },
  right: { justifyContent: 'flex-end', gap: spacing.sm },
  title: { flex: 1, textAlign: 'center' },
  iconBtn: { alignItems: 'center', justifyContent: 'center' },
});
