import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { GlassSurface, NATIVE_LIQUID_GLASS } from './GlassSurface';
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

const gradients: Record<'primary' | 'danger', readonly [string, string]> = {
  primary: [brand.greenLight, brand.greenDark],
  danger: ['#FF8A8A', '#E25555'],
};

/** Botão em cápsula com vidro líquido; encolhe levemente ao toque (como nos controles do iOS 26). */
export function GlassButton({ title, onPress, variant = 'primary', icon, loading, disabled, size = 'md', style }: GlassButtonProps) {
  const { colors } = useTheme();
  const [scale] = useState(() => new Animated.Value(1));
  const animate = (to: number) => Animated.spring(scale, { toValue: to, useNativeDriver: true, speed: 40, bounciness: 8 }).start();

  const filled = variant === 'primary' || variant === 'danger';
  const textColor = filled ? '#FFFFFF' : variant === 'ghost' ? colors.textSecondary : brand.green;
  const height = size === 'sm' ? 40 : 50;

  return (
    <Animated.View style={[{ transform: [{ scale }], opacity: disabled ? 0.5 : 1 }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled, busy: !!loading }}
        disabled={disabled || loading}
        onPressIn={() => animate(0.96)}
        onPressOut={() => animate(1)}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onPress?.();
        }}
      >
        <GlassSurface
          radius={radius.pill}
          interactive
          flat={variant === 'ghost'}
          tintColor={filled && NATIVE_LIQUID_GLASS ? (variant === 'danger' ? '#E25555' : brand.green) : undefined}
          style={[styles.base, { height }, variant === 'secondary' && { borderWidth: 1.5, borderColor: brand.green }]}
        >
          {filled && !NATIVE_LIQUID_GLASS ? (
            <View style={[StyleSheet.absoluteFill, styles.clip]}>
              <LinearGradient colors={gradients[variant]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <LinearGradient
                colors={['rgba(255,255,255,0.45)', 'rgba(255,255,255,0)']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 0.55 }}
                style={StyleSheet.absoluteFill}
              />
            </View>
          ) : null}
          {loading ? (
            <ActivityIndicator color={textColor} />
          ) : (
            <View style={styles.row}>
              {icon}
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.text, { color: textColor, fontSize: size === 'sm' ? 13 : 15 }]}>
                {title}
              </Text>
            </View>
          )}
        </GlassSurface>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  clip: { borderRadius: radius.pill, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  text: { fontFamily: fonts.semibold },
});
