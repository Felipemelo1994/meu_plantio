import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/theme/ThemeProvider';
import { brand } from '@/theme/tokens';

/**
 * Fundo com gradiente e "manchas" de cor desfocadas. O vidro precisa de algo
 * colorido atrás para o efeito de refração/blur aparecer.
 */
export function AmbientBackground({ children }: { children?: ReactNode }) {
  const { colors, scheme } = useTheme();
  const blobOpacity = scheme === 'dark' ? 0.35 : 0.55;
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <LinearGradient colors={colors.backgroundAccent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.blob, { top: -80, right: -60, backgroundColor: brand.mint, opacity: blobOpacity }]} />
        <View style={[styles.blob, styles.small, { top: 260, left: -90, backgroundColor: brand.lime, opacity: blobOpacity }]} />
        <View style={[styles.blob, { bottom: -120, right: -40, backgroundColor: brand.sage, opacity: blobOpacity * 0.6 }]} />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  blob: { position: 'absolute', width: 320, height: 320, borderRadius: 160 },
  small: { width: 240, height: 240, borderRadius: 120 },
});
