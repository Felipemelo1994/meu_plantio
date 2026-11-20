import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface, NATIVE_LIQUID_GLASS } from './GlassSurface';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, radius, spacing, type as t } from '@/theme/tokens';

/**
 * Cabeçalho em cartão de vidro com o gradiente cinza→lima do Figma
 * (seta de voltar, título verde centralizado e ação opcional à direita).
 */
export function GlassHeader({ title, back = true, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { scheme } = useTheme();
  return (
    <View style={[styles.wrap, { paddingTop: insets.top + spacing.sm }]}>
      <GlassSurface radius={radius.lg} style={styles.card}>
        {!NATIVE_LIQUID_GLASS ? (
          <LinearGradient
            colors={scheme === 'dark' ? ['rgba(255,255,255,0.02)', 'rgba(35,167,99,0.18)'] : ['rgba(238,238,238,0.2)', 'rgba(230,255,190,0.85)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={[StyleSheet.absoluteFill, styles.clip]}
          />
        ) : null}
        <View style={styles.side}>
          {back ? (
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} accessibilityLabel="Voltar">
              <Ionicons name="arrow-back" size={26} color={brand.green} />
            </Pressable>
          ) : null}
        </View>
        <Text numberOfLines={1} style={[t.title, styles.title]}>
          {title}
        </Text>
        <View style={[styles.side, styles.right]}>{right}</View>
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, zIndex: 10 },
  card: { height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg },
  clip: { borderRadius: radius.lg, overflow: 'hidden' },
  side: { width: 36 },
  right: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center', color: brand.green },
});
