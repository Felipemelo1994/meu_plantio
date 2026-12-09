import { useEffect, useId, useState, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient as SvgLinear, Rect, Stop } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useBackgroundBlurTarget } from '../glass/BlurTargets';
import { GlassLayer } from '../glass/GlassLayer';
import { PressableScale } from '../glass/PressableScale';
import { brand, fonts, radius, spacing } from '@/theme/tokens';

/*
 * Formulário das telas de entrada (login e criar conta): rótulo acima do campo, campo em pílula escura com
 * ícone à esquerda e borda iluminada no canto superior esquerdo (que fica verde no foco), e botão em pílula de
 * vidro verde translúcido.
 */

const FIELD_HEIGHT = 54;
const PLACEHOLDER = '#7C817E';
const ICON = '#9AA19D';

/** Contorno da pílula em degradê (só a linha: o miolo fica livre para o vidro translúcido aparecer). */
function GradientStroke({ width, stops }: { width: number; stops: readonly { offset: number; color: string; opacity: number }[] }) {
  const id = `stroke${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const h = FIELD_HEIGHT;
  return (
    <Svg pointerEvents="none" width={width} height={h} style={StyleSheet.absoluteFill}>
      <Defs>
        <SvgLinear id={id} x1="0" y1="0" x2="1" y2="1">
          {stops.map((s) => (
            <Stop key={s.offset} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
          ))}
        </SvgLinear>
      </Defs>
      <Rect x={0.5} y={0.5} width={width - 1} height={h - 1} rx={(h - 1) / 2} fill="none" stroke={`url(#${id})`} strokeWidth={1} />
    </Svg>
  );
}

const IDLE_STROKE = [
  { offset: 0, color: '#FFFFFF', opacity: 0.32 },
  { offset: 0.55, color: '#FFFFFF', opacity: 0.08 },
  { offset: 1, color: '#FFFFFF', opacity: 0.14 },
] as const;
const FOCUS_STROKE = [
  { offset: 0, color: brand.accentBright, opacity: 1 },
  { offset: 1, color: brand.accent, opacity: 0.35 },
] as const;
const ERROR_STROKE = [
  { offset: 0, color: '#FF8A8A', opacity: 1 },
  { offset: 1, color: '#F05D5D', opacity: 0.35 },
] as const;

/**
 * Moldura do campo: vidro Liquid Glass translúcido (fundo desfocado atrás), contorno em degradê claro e, por
 * cima, um contorno verde que aparece no foco (ou vermelho com erro).
 */
function FieldFrame({ active, error, children }: { active: boolean; error?: boolean; children: ReactNode }) {
  const bg = useBackgroundBlurTarget();
  const [width, setWidth] = useState(0);
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(active || error ? 1 : 0, { duration: 200 });
  }, [active, error, p]);
  const glow = useAnimatedStyle(() => ({ opacity: p.value }));

  return (
    <View style={styles.frame} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <GlassLayer key={bg?.key} radius={FIELD_HEIGHT / 2} tone="field" rim={false} blur={18} blurTarget={bg?.target} />
      {width > 0 ? (
        <>
          <GradientStroke width={width} stops={IDLE_STROKE} />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glow]}>
            <GradientStroke width={width} stops={error ? ERROR_STROKE : FOCUS_STROKE} />
          </Animated.View>
        </>
      ) : null}
      <View style={styles.inner}>{children}</View>
    </View>
  );
}

export interface AuthFieldProps extends TextInputProps {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  error?: string;
  /** Mostra o olho para exibir ou ocultar a senha. */
  secureToggle?: boolean;
  ref?: Ref<TextInputInstance>;
}

/** Campo de texto: rótulo em cima, ícone à esquerda e (para senha) olho à direita. */
export function AuthField({ label, icon, error, secureToggle, onFocus, onBlur, ref, ...rest }: AuthFieldProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureToggle);

  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <FieldFrame active={focused} error={!!error}>
        <Ionicons name={icon} size={18} color={focused ? brand.accentBright : ICON} />
        <TextInput
          ref={ref}
          placeholderTextColor={PLACEHOLDER}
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
          style={styles.input}
          {...rest}
        />
        {secureToggle ? (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={12} accessibilityLabel={hidden ? 'Mostrar senha' : 'Ocultar senha'}>
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={19} color={ICON} />
          </Pressable>
        ) : null}
      </FieldFrame>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

/** Campo que abre uma escolha (ex.: núcleo), com a mesma aparência dos campos de texto. */
export function AuthPressField({
  label,
  icon,
  value,
  placeholder,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  value?: string;
  placeholder: string;
  onPress: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <FieldFrame active={pressed}>
          <Ionicons name={icon} size={18} color={ICON} />
          <Text numberOfLines={1} style={[styles.input, styles.pressText, { color: value ? '#FFFFFF' : PLACEHOLDER }]}>
            {value || placeholder}
          </Text>
          <Ionicons name="chevron-down" size={18} color={ICON} />
        </FieldFrame>
      </Pressable>
    </View>
  );
}

/** Botão principal: pílula de vidro verde translúcido, com o fundo desfocado atrás. */
export function AuthButton({ title, onPress, loading }: { title: string; onPress: () => void; loading?: boolean }) {
  const bg = useBackgroundBlurTarget();
  return (
    <PressableScale onPress={onPress} disabled={loading} accessibilityRole="button" accessibilityState={{ busy: !!loading }}>
      <View style={styles.button}>
        <GlassLayer key={bg?.key} radius={FIELD_HEIGHT / 2} tone="accentGlass" blur={18} blurTarget={bg?.target} />
        {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{title}</Text>}
      </View>
    </PressableScale>
  );
}

/** Título grande centralizado com subtítulo (o título pode ser um texto ou um componente, como o BrandTitle). */
export function AuthTitle({ title, subtitle }: { title: ReactNode; subtitle: string }) {
  return (
    <View style={styles.titleWrap}>
      {typeof title === 'string' ? <Text style={styles.title}>{title}</Text> : title}
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

/*
 * Nome do app em letras de carimbo: "MEU" pequeno no alto à esquerda e "PLANTIO" grande embaixo, cada letra
 * um pouco torta e fora da linha, como se tivesse sido carimbada à mão.
 */
const STAMP_TOP = [
  { c: 'M', rotate: -4, y: 1 },
  { c: 'E', rotate: 3, y: -2 },
  { c: 'U', rotate: -2, y: 2 },
];
const STAMP_MAIN = [
  { c: 'P', rotate: -5, y: 3 },
  { c: 'L', rotate: 3, y: -5 },
  { c: 'A', rotate: -2, y: 2 },
  { c: 'N', rotate: 4, y: -3 },
  { c: 'T', rotate: -3, y: 4 },
  { c: 'I', rotate: 2, y: -4 },
  { c: 'O', rotate: -4, y: 1, logo: true }, // o O é o logo do MeuPlantio
];

/** Logo nas cores originais, com a mesma textura de carimbo gasto das letras (gerado a partir de logo.png). */
const logoStamp = require('../../../assets/images/logo-stamp.png');

/** Nome MeuPlantio no estilo carimbo (leitores de tela leem "MeuPlantio"). */
export function BrandTitle() {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="MeuPlantio" style={styles.brand}>
      <View style={[styles.brandRow, styles.brandTop]}>
        {STAMP_TOP.map((l, i) => (
          <Text key={i} style={[styles.stampSmall, { transform: [{ translateY: l.y }, { rotate: l.rotate + 'deg' }] }]}>
            {l.c}
          </Text>
        ))}
      </View>
      <View style={styles.brandRow}>
        {STAMP_MAIN.map((l, i) =>
          l.logo ? (
            <Image key={i} source={logoStamp} style={[styles.stampLogo, { transform: [{ translateY: l.y }, { rotate: l.rotate + 'deg' }] }]} />
          ) : (
            <Text key={i} style={[styles.stampBig, { transform: [{ translateY: l.y }, { rotate: l.rotate + 'deg' }] }]}>
              {l.c}
            </Text>
          ),
        )}
      </View>
    </View>
  );
}

/** Texto do rodapé com link (ex.: "Não tem uma conta? Criar conta"). */
export function AuthFooter({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  return (
    <Text style={styles.footer}>
      {text}{' '}
      <Text style={styles.link} onPress={onPress} suppressHighlighting>
        {action}
      </Text>
    </Text>
  );
}

export const authStyles = StyleSheet.create({
  link: { color: brand.accentBright, fontFamily: fonts.medium, fontSize: 13 },
  error: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: 'center' },
});

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  label: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 13 },
  frame: { height: FIELD_HEIGHT, borderRadius: radius.pill, padding: 1 },
  inner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
  },
  input: { flex: 1, color: '#FFFFFF', fontFamily: fonts.regular, fontSize: 14, paddingVertical: 0 },
  // O TextInput do Android tem ~4dp de padding interno; alinha o texto do seletor com os inputs.
  pressText: { includeFontPadding: false, paddingLeft: Platform.OS === 'android' ? 4 : 0 },
  error: { color: brand.danger, fontFamily: fonts.regular, fontSize: 12, marginLeft: 18 },
  button: {
    height: FIELD_HEIGHT,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 15 },
  titleWrap: { alignItems: 'center', gap: spacing.xs },
  brand: { alignItems: 'flex-start', marginBottom: spacing.xs },
  brandRow: { flexDirection: 'row', alignItems: 'flex-end' },
  brandTop: { marginLeft: 5, marginBottom: -8 },
  stampSmall: { color: '#F3F6F1', fontFamily: fonts.stamp, fontSize: 32, lineHeight: 42, marginHorizontal: 1 },
  // Do tamanho de uma letra maiúscula, apoiado na mesma linha das letras
  stampLogo: { width: 62, height: 62, marginLeft: 5, marginBottom: 11 },
  stampBig: { color: '#F3F6F1', fontFamily: fonts.stamp, fontSize: 66, lineHeight: 80, marginHorizontal: 2 },
  title: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 30, lineHeight: 38, textAlign: 'center' },
  subtitle: { color: '#B9BFBB', fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 280 },
  footer: { color: '#D5D9D6', fontFamily: fonts.regular, fontSize: 13, textAlign: 'center' },
  link: { color: brand.accentBright, fontFamily: fonts.medium },
});
