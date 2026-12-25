import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { PressableScale } from './PressableScale';
import { brand, fonts, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';
import { LogoSpinner } from '@/components/LogoRefresh';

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

const textColor = (colors: Palette): Record<Variant, string> => ({
  primary: colors.onAccent,
  secondary: colors.text,
  danger: brand.danger,
  ghost: colors.ink(0.65),
});

/**
 * Botão no estilo dos blocos do perfil: retângulo de cantos arredondados com borda fina.
 * `primary`: degradê verde (como os medidores); `secondary`: bloco escuro translúcido; `danger`: bloco
 * tingido de vermelho com o texto vermelho; `ghost`: só o texto. Afunda com mola ao toque.
 */
export function GlassButton({ title, onPress, variant = 'primary', icon, loading, disabled, size = 'md', style }: GlassButtonProps) {
  const styles = useStyles(makeStyles);
  const height = size === 'sm' ? 42 : 52;
  const radius = size === 'sm' ? 14 : 18;
  const color = textColor(useColors())[variant];

  return (
    <PressableScale
      style={style}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
    >
      <View style={[styles.base, { height, borderRadius: radius }, variant !== 'ghost' && styles[variant], disabled && styles.disabled]}>
        {variant === 'primary' ? (
          <LinearGradient
            colors={[brand.accent, brand.accentDeep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          />
        ) : null}
        {loading ? (
          <LogoSpinner size={22} color={color} />
        ) : (
          <View style={styles.row}>
            {icon}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.text, { color, fontSize: size === 'sm' ? 13 : 15 }]}
            >
              {title}
            </Text>
          </View>
        )}
      </View>
    </PressableScale>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, overflow: 'hidden' },
  primary: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.ink(0.22) },
  secondary: { backgroundColor: colors.ink(0.06), borderWidth: StyleSheet.hairlineWidth, borderColor: colors.ink(0.14) },
  danger: { backgroundColor: 'rgba(240,93,93,0.12)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(240,93,93,0.4)' },
  disabled: { opacity: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  text: { fontFamily: fonts.semibold, letterSpacing: 0.2 },
});
