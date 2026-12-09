import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GlassView } from 'expo-glass-effect';
import { useBackgroundBlurTarget } from './BlurTargets';
import { GlassLayer, type GlassTone } from './GlassLayer';
import { NATIVE_LIQUID_GLASS } from './GlassSurface';
import { PressableScale } from './PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius } from '@/theme/tokens';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface GlassButtonProps {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  size?: 'md' | 'sm';
  style?: StyleProp<ViewStyle>;
}

const look: Record<Exclude<Variant, 'ghost'>, { tone: GlassTone; tint?: string; glow?: string }> = {
  primary: { tone: 'accentGlass', tint: 'rgba(35,167,99,0.45)', glow: brand.accent },
  danger: { tone: 'dangerGlass', tint: 'rgba(240,93,93,0.45)', glow: '#F05D5D' },
  secondary: { tone: 'smoke' },
};

/** Desfoque dos botões: baixo, para o vidro continuar claro e o texto legível. */
const BUTTON_BLUR = 18;

/**
 * Botão em pílula de vidro Liquid Glass, translúcido e com desfoque do fundo atrás (no Android, o gradiente
 * de `AmbientBackground`). `primary`: vidro tingido de verde; `danger`: tingido de vermelho;
 * `secondary`: vidro escurecido (legível sobre conteúdo); `ghost`: só o texto. Afunda com mola ao toque.
 */
export function GlassButton({ title, onPress, variant = 'primary', icon, loading, disabled, size = 'md', style }: GlassButtonProps) {
  const { colors } = useTheme();
  const bg = useBackgroundBlurTarget();
  const l =variant === 'ghost' ? null : look[variant];
  const height = size === 'sm' ? 42 : 54;
  const textColor = variant === 'primary' || variant === 'danger' ? '#FFFFFF' : variant === 'ghost' ? colors.textSecondary : colors.text;
  // Brilho colorido embaixo só no iOS (no Android a `elevation` atrás do vidro vira mancha)
  const glow =
    l?.glow && Platform.OS === 'ios'
      ? { shadowColor: l.glow, shadowOpacity: 0.55, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }
      : null;

  return (
    <PressableScale
      style={style}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
    >
      <View style={[styles.base, { height }, glow]}>
        {l ? (
          NATIVE_LIQUID_GLASS ? (
            <GlassView glassEffectStyle="regular" tintColor={l.tint} isInteractive colorScheme="dark" style={[StyleSheet.absoluteFill, styles.pill]} />
          ) : (
            <GlassLayer key={bg?.key} radius={height / 2} tone={l.tone} blur={BUTTON_BLUR} blurTarget={bg?.target} />
          )
        ) : null}
        {loading ? (
          <ActivityIndicator color={textColor} />
        ) : (
          <View style={styles.row}>
            {icon}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.text, { color: textColor, fontSize: size === 'sm' ? 13 : 15 }]}
            >
              {title}
            </Text>
          </View>
        )}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: radius.pill },
  pill: { borderRadius: radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  text: { fontFamily: fonts.semibold, letterSpacing: 0.2 },
});
