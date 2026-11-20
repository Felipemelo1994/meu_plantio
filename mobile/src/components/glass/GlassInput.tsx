import { useState, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GlassSurface } from './GlassSurface';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, type as t } from '@/theme/tokens';

export interface GlassInputProps extends TextInputProps {
  label: string;
  error?: string;
  /** Elemento à direita, ex.: botão "Registrar local". */
  trailing?: ReactNode;
  /** Mostra o ícone de olho para senhas (como no Figma). */
  secureToggle?: boolean;
  ref?: Ref<TextInputInstance>;
}

/** Campo com rótulo pequeno no topo (padrão das telas de formulário do Figma). */
export function GlassInput({ label, error, trailing, secureToggle, secureTextEntry, style, onFocus, onBlur, ref, ...rest }: GlassInputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureTextEntry || !!secureToggle);

  return (
    <View style={styles.wrap}>
      <GlassSurface
        flat
        radius={radius.lg}
        style={[
          styles.box,
          { borderColor: error ? brand.danger : focused ? brand.green : colors.hairline },
        ]}
      >
        <View style={styles.field}>
          <Text style={[styles.label, { color: focused ? brand.green : colors.textMuted }]}>{label}</Text>
          <TextInput
            ref={ref}
            placeholderTextColor={colors.placeholder}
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
      </GlassSurface>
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
  return (
    <View style={styles.wrap}>
      <GlassSurface flat radius={radius.lg} style={[styles.box, { borderColor: error ? brand.danger : colors.hairline }]}>
        <Pressable style={[styles.field, styles.pressRow]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
          <View style={styles.flex}>
            <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
            <Text numberOfLines={1} style={[styles.input, { color: value ? colors.text : colors.placeholder }]}>
              {value || placeholder || 'Selecionar'}
            </Text>
          </View>
          {trailing ? null : <Ionicons name={icon} size={18} color={colors.textMuted} />}
        </Pressable>
        {trailing}
      </GlassSurface>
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
    paddingRight: 8,
    borderWidth: 1,
    gap: 8,
    overflow: 'hidden',
  },
  field: { flex: 1, paddingVertical: 8, paddingRight: 8 },
  pressRow: { flexDirection: 'row', alignItems: 'center' },
  label: { fontFamily: fonts.medium, fontSize: 10, letterSpacing: 0.2 },
  input: { fontFamily: fonts.regular, fontSize: 15, paddingVertical: 2, minHeight: 24 },
  error: { color: brand.danger, marginLeft: 14 },
});
