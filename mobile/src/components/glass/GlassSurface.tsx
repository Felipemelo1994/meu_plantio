import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/theme/ThemeProvider';
import { radius as r } from '@/theme/tokens';

/** iOS 26+: usa o material Liquid Glass nativo da Apple. Demais plataformas: blur + reflexo simulados. */
export const NATIVE_LIQUID_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

export interface GlassSurfaceProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** Mais opaco: usado em modais e na tab bar, onde o texto precisa de contraste. */
  strong?: boolean;
  /** Reage ao toque (só tem efeito no Liquid Glass nativo). */
  interactive?: boolean;
  /** Cor que tinge o vidro, ex.: verde da marca em botões primários. */
  tintColor?: string;
  /** "clear" deixa o fundo mais visível, como o vidro transparente da Apple. */
  variant?: 'regular' | 'clear';
  /** Sem sombra: para itens aninhados dentro de outra superfície de vidro. */
  flat?: boolean;
}

export function GlassSurface({
  children,
  style,
  radius = r.lg,
  strong,
  interactive,
  tintColor,
  variant = 'regular',
  flat,
}: GlassSurfaceProps) {
  const { colors, scheme } = useTheme();
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  const shadow = flat
    ? null
    : {
        shadowColor: colors.shadow,
        shadowOpacity: scheme === 'dark' ? 0.45 : 0.14,
        shadowRadius: 25,
        shadowOffset: { width: 0, height: 10 },
        elevation: 6,
      };

  if (NATIVE_LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle={variant}
        isInteractive={interactive}
        tintColor={tintColor}
        colorScheme={scheme}
        style={[shape, style]}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View style={[shape, shadow, style]}>
      <View style={[StyleSheet.absoluteFill, shape, styles.clip]} pointerEvents="none">
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={variant === 'clear' ? 25 : 55}
            tint={scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tintColor ?? (strong || Platform.OS !== 'ios' ? colors.glassTintStrong : colors.glassTint) },
            tintColor ? { opacity: 0.92 } : null,
          ]}
        />
        {/* Reflexo especular no topo — a "borda de luz" característica do Liquid Glass */}
        <LinearGradient
          colors={colors.glassHighlight}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.6 }}
          style={[StyleSheet.absoluteFill, { opacity: tintColor ? 0.45 : 1 }]}
        />
        <View style={[StyleSheet.absoluteFill, shape, styles.rim, { borderColor: colors.border }]} />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  rim: { borderWidth: StyleSheet.hairlineWidth * 2 },
});
