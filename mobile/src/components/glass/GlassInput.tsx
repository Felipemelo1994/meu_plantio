import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, type as t } from '@/theme/tokens';

export interface GlassInputProps extends TextInputProps {
  label: string;
  error?: string;
  /** Elemento à direita, ex.: botão "Registrar local". */
  trailing?: ReactNode;
  /** Mostra o ícone de olho para senhas. */
  secureToggle?: boolean;
  ref?: Ref<TextInputInstance>;
}

/** Campos no estilo dos blocos do perfil: retângulo de cantos arredondados com borda fina. */
const FIELD_HEIGHT = 58;
const FIELD_RADIUS = 18;

/** Borda e rótulo que acendem em verde suavemente no foco (ou em vermelho com erro). */
function useFocusRing(focused: boolean, error?: string) {
  const { colors } = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(focused ? 1 : 0, { duration: 220 });
  }, [focused, p]);
  const idle = error ? brand.danger : colors.ink(0.14);
  const active = error ? brand.danger : brand.accent;
  // Cores em variáveis simples: a animação roda na thread de UI e não pode chamar funções do tema
  const fill = colors.ink(0.06);
  const muted = colors.textMuted;
  const box = useAnimatedStyle(() => ({
    borderColor: interpolateColor(p.value, [0, 1], [idle, active]),
    // Bloco escuro translúcido que ganha um leve tom verde no foco
    backgroundColor: interpolateColor(p.value, [0, 1], [fill, 'rgba(35,167,99,0.12)']),
  }));
  const label = useAnimatedStyle(() => ({ color: interpolateColor(p.value, [0, 1], [muted, brand.accent]) }));
  return { box, label };
}

/** Campo de texto com rótulo pequeno no topo, no estilo dos blocos do perfil. */
export function GlassInput({
  label,
  error,
  trailing,
  secureToggle,
  secureTextEntry,
  style,
  onFocus,
  onBlur,
  ref,
  ...rest
}: GlassInputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureTextEntry || !!secureToggle);
  const ring = useFocusRing(focused, error);

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.box, ring.box]}>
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
            <AppIcon name={hidden ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
        {trailing}
      </Animated.View>
      {error ? <Text style={[t.caption, styles.error, { color: colors.vivid(brand.danger) }]}>{error}</Text> : null}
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
  icon?: AppIconName;
  error?: string;
  trailing?: ReactNode;
}) {
  const { colors } = useTheme();
  const [pressed, setPressed] = useState(false);
  const ring = useFocusRing(pressed, error);
  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.box, ring.box]}>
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
          {trailing ? null : <AppIcon name={icon} size={18} color={colors.textMuted} />}
        </Pressable>
        {trailing}
      </Animated.View>
      {error ? <Text style={[t.caption, styles.error, { color: colors.vivid(brand.danger) }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  flex: { flex: 1 },
  box: {
    minHeight: FIELD_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 14,
    borderWidth: 1,
    borderRadius: FIELD_RADIUS,
    borderCurve: 'continuous',
    gap: 8,
    overflow: 'hidden',
  },
  field: { flex: 1, paddingVertical: 8, paddingRight: 8 },
  pressRow: { flexDirection: 'row', alignItems: 'center' },
  label: { fontFamily: fonts.medium, fontSize: 10, letterSpacing: 0.3 },
  // Sem o recuo interno do TextInput do Android: o texto alinha com o dos campos de escolha
  input: { fontFamily: fonts.regular, fontSize: 15, paddingVertical: 2, paddingHorizontal: 0, minHeight: 24 },
  error: { marginLeft: 6 },
});
