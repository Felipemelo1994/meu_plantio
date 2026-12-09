import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useBackgroundBlurTarget } from './BlurTargets';
import { GlassLayer } from './GlassLayer';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, type as t } from '@/theme/tokens';

export interface GlassInputProps extends TextInputProps {
  label: string;
  error?: string;
  /** Elemento à direita, ex.: botão "Registrar local". */
  trailing?: ReactNode;
  /** Mostra o ícone de olho para senhas. */
  secureToggle?: boolean;
  ref?: Ref<TextInputInstance>;
}

/** Borda e rótulo que acendem em verde suavemente no foco (ou em vermelho com erro). */
function useFocusRing(focused: boolean, error?: string) {
  const { colors } = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(focused ? 1 : 0, { duration: 220 });
  }, [focused, p]);
  const idle = error ? brand.danger : 'rgba(255,255,255,0.14)';
  const active = error ? brand.danger : brand.accent;
  const box = useAnimatedStyle(() => ({
    borderColor: interpolateColor(p.value, [0, 1], [idle, active]),
    // Por cima do vidro: um leve tom verde no foco
    backgroundColor: interpolateColor(p.value, [0, 1], ['rgba(35,167,99,0)', 'rgba(35,167,99,0.10)']),
  }));
  const label = useAnimatedStyle(() => ({ color: interpolateColor(p.value, [0, 1], [colors.textMuted, brand.accent]) }));
  return { box, label };
}

/** Vidro do campo: translúcido e com o fundo desfocado atrás (no Android, o gradiente de AmbientBackground). */
function FieldGlass() {
  const bg = useBackgroundBlurTarget();
  return <GlassLayer key={bg?.key} radius={radius.lg} tone="clear" rim={false} blur={18} blurTarget={bg?.target} />;
}

/** Campo de vidro Liquid Glass com rótulo pequeno no topo. */
export function GlassInput({ label, error, trailing, secureToggle, secureTextEntry, style, onFocus, onBlur, ref, ...rest }: GlassInputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureTextEntry || !!secureToggle);
  const ring = useFocusRing(focused, error);

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.box, ring.box]}>
        {/* Vidro do campo; a borda fica no próprio campo, que acende em verde no foco */}
        <FieldGlass />
        <View style={styles.field}>
          <Animated.Text style={[styles.label, ring.label]}>{label}</Animated.Text>
          <TextInput
            ref={ref}
            placeholderTextColor={colors.placeholder}
            selectionColor={brand.accent}
            cursorColor={brand.accent}
            secureTextEntry={hidden}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            style={[styles.input, { color: colors.text }, style]}
            {...rest}
          />
        </View>
        {secureToggle ? (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityLabel={hidden ? 'Mostrar senha' : 'Ocultar senha'}>
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
        {trailing}
      </Animated.View>
      {error ? <Text style={[t.caption, styles.error]}>{error}</Text> : null}
    </View>
  );
}

export function GlassField({
  label,
  value,
  placeholder,
  onPress,
  icon = 'chevron-down',
  error,
  trailing,
}: {
  label: string;
  value?: string;
  placeholder?: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  error?: string;
  trailing?: ReactNode;
}) {
  const { colors } = useTheme();
  const [pressed, setPressed] = useState(false);
  const ring = useFocusRing(pressed, error);
  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.box, ring.box]}>
        {/* Vidro do campo; a borda fica no próprio campo, que acende em verde no foco */}
        <FieldGlass />
        <Pressable
          style={[styles.field, styles.pressRow]}
          onPress={onPress}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <View style={styles.flex}>
            <Animated.Text style={[styles.label, ring.label]}>{label}</Animated.Text>
            <Text numberOfLines={1} style={[styles.input, { color: value ? colors.text : colors.placeholder }]}>
              {value || placeholder || 'Selecionar'}
            </Text>
          </View>
          {trailing ? null : <Ionicons name={icon} size={18} color={colors.textMuted} />}
        </Pressable>
        {trailing}
      </Animated.View>
      {error ? <Text style={[t.caption, styles.error]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  flex: { flex: 1 },
  box: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 18,
    paddingRight: 10,
    borderWidth: 1,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    gap: 8,
    overflow: 'hidden',
  },
  field: { flex: 1, paddingVertical: 8, paddingRight: 8 },
  pressRow: { flexDirection: 'row', alignItems: 'center' },
  label: { fontFamily: fonts.medium, fontSize: 10, letterSpacing: 0.3 },
  input: { fontFamily: fonts.regular, fontSize: 15, paddingVertical: 2, minHeight: 24 },
  error: { color: brand.danger, marginLeft: 14 },
});
