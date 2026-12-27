import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { FrostGlass } from '../glass/FrostGlass';
import { GlassButton } from '../glass/GlassButton';
import { brand, fonts, spacing } from '@/theme/tokens';

/*
 * Formulário das telas de entrada (login e criar conta): rótulo acima do campo, campo no vidro fosco dos cards e
 * modais com ícone à esquerda e borda que fica verde no foco, e o botão verde padrão do app.
 */

const FIELD_HEIGHT = 54;
const FIELD_RADIUS = 18;
const PLACEHOLDER = '#A3ABA6';
const ICON = '#9AA19D';

/**
 * Moldura do campo: o vidro fosco dos cards e modais (o fundo atrás, com a paisagem, vira só manchas de cor e o
 * texto lê bem por cima), com borda fina que acende em verde no foco (ou vermelha com erro).
 */
function FieldFrame({ active, error, children }: { active: boolean; error?: boolean; children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(active || error ? 1 : 0, { duration: 200 }));
  }, [active, error, p]);
  const on = error ? brand.danger : brand.accent;
  // Borda e tinta do foco numa camada sobre o vidro (o vidro cobriria a borda e o fundo da própria moldura)
  const edge = useAnimatedStyle(() => ({
    borderColor: interpolateColor(p.value, [0, 1], ['rgba(255,255,255,0.16)', on]),
    backgroundColor: interpolateColor(p.value, [0, 1], ['rgba(255,255,255,0.03)', error ? 'rgba(240,93,93,0.1)' : 'rgba(35,167,99,0.14)']),
  }));
  return (
    <View style={styles.frame}>
      <FrostGlass radius={FIELD_RADIUS} />
      <Animated.View pointerEvents="none" style={[styles.frameEdge, edge]} />
      {children}
    </View>
  );
}

export interface AuthFieldProps extends TextInputProps {
  label: string;
  icon: AppIconName;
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
        <AppIcon name={icon} size={18} color={focused ? brand.accentBright : ICON} />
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
            <AppIcon name={hidden ? 'eye-off-outline' : 'eye-outline'} size={19} color={ICON} />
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
  icon: AppIconName;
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
          <AppIcon name={icon} size={18} color={ICON} />
          <Text numberOfLines={1} style={[styles.input, styles.pressText, { color: value ? '#FFFFFF' : PLACEHOLDER }]}>
            {value || placeholder}
          </Text>
          <AppIcon name="chevron-down" size={18} color={ICON} />
        </FieldFrame>
      </Pressable>
    </View>
  );
}

/** Botão principal: o mesmo botão verde do resto do app. */
export function AuthButton({ title, onPress, loading }: { title: string; onPress: () => void; loading?: boolean }) {
  return <GlassButton title={title} onPress={onPress} loading={loading} />;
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

/** Logo nas cores originais, com a mesma textura de carimbo gasto das letras (gerado a partir de logo.png). */
const logoStamp = require('../../../assets/images/logo-stamp.png');

/** Texto do selo: "MEU PLANTIO" duas vezes em volta do logo, com um ponto entre as repetições. */
const RING_TEXT = 'MEU PLANTIO';
/** Graus por unidade de largura de letra (o texto de cada arco ocupa uns 145°). */
const DEG_PER_UNIT = 13.6;
const LOGO = 160; // logo no centro
// O miolo em espiral fica um pouco abaixo do centro da imagem (a folha de cima é maior): sobe o logo para o miolo
// ficar no centro do círculo de texto
const LOGO_SHIFT = -LOGO * 0.047;
const RING_FONT = 20;
const RING_RADIUS = LOGO / 2 + 18; // raio da linha do texto (centro das letras)
const CHAR_BOX = 28; // caixa de cada letra (centralizada no ponto do círculo)
const BRAND_SIZE = (RING_RADIUS + CHAR_BOX / 2) * 2;

/**
 * Letras do selo redondo, como num carimbo: o texto corre sempre no sentido horário, com as letras de pé para fora.
 * O primeiro "MEU PLANTIO" fica centralizado em cima e o segundo embaixo (de cabeça para baixo, seguindo o círculo).
 * Espaços e o I ocupam menos que as outras letras; cada letra ganha um leve desvio, como se tivesse sido carimbada à mão.
 */
const RING_CHARS = (() => {
  const weight = (c: string) => (c === ' ' ? 0.9 : c === 'I' ? 0.6 : c === 'M' ? 1.2 : 1);
  const chars = [...RING_TEXT];
  const span = chars.reduce((sum, c) => sum + weight(c), 0) * DEG_PER_UNIT;
  const arc = (center: number, seed: number) => {
    let acc = 0;
    return chars.map((c, i) => {
      const w = weight(c) * DEG_PER_UNIT;
      const angle = center + acc + w / 2 - span / 2;
      acc += w;
      const k = i + seed;
      return { c, angle, tilt: ((k * 37) % 7) - 3, lift: ((k * 53) % 5) - 2 };
    });
  };
  const dot = (angle: number) => ({ c: '•', angle, tilt: 0, lift: 0 });
  return [...arc(0, 0), dot(90), ...arc(180, 11), dot(270)];
})();

/** Marca do app: logo grande em carimbo num selo com "MEU PLANTIO • MEU PLANTIO •" em volta (leitores de tela: "MeuPlantio"). */
export function BrandTitle() {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="MeuPlantio" style={styles.brand}>
      {RING_CHARS.map((l, i) =>
        l.c === ' ' ? null : (
          <Text
            key={i}
            style={[
              styles.ringChar,
              // Gira até o ângulo da letra e sobe até o raio: a letra fica de pé para fora do círculo
              { transform: [{ rotate: l.angle + 'deg' }, { translateY: -(RING_RADIUS + l.lift) }, { rotate: l.tilt + 'deg' }] },
            ]}
          >
            {l.c}
          </Text>
        ),
      )}
      <Image source={logoStamp} style={styles.brandLogo} />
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
  frame: {
    height: FIELD_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: FIELD_RADIUS,
  },
  frameEdge: { ...StyleSheet.absoluteFill, borderRadius: FIELD_RADIUS, borderCurve: 'continuous', borderWidth: 1 },
  input: { flex: 1, color: '#FFFFFF', fontFamily: fonts.regular, fontSize: 14, paddingVertical: 0 },
  // O TextInput do Android tem ~4dp de padding interno; alinha o texto do seletor com os inputs.
  pressText: { includeFontPadding: false, paddingLeft: Platform.OS === 'android' ? 4 : 0 },
  error: { color: brand.danger, fontFamily: fonts.regular, fontSize: 12, marginLeft: 6 },
  titleWrap: { alignItems: 'center', gap: spacing.xs },
  brand: { width: BRAND_SIZE, height: BRAND_SIZE, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  brandLogo: { width: LOGO, height: LOGO, transform: [{ translateY: LOGO_SHIFT }] },
  ringChar: {
    position: 'absolute',
    left: BRAND_SIZE / 2 - CHAR_BOX / 2,
    top: BRAND_SIZE / 2 - CHAR_BOX / 2,
    width: CHAR_BOX,
    height: CHAR_BOX,
    color: '#F3F6F1',
    fontFamily: fonts.stamp,
    fontSize: RING_FONT,
    lineHeight: CHAR_BOX,
    textAlign: 'center',
  },
  title: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 30, lineHeight: 38, textAlign: 'center' },
  subtitle: { color: '#B9BFBB', fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 280 },
  footer: { color: '#D5D9D6', fontFamily: fonts.regular, fontSize: 13, textAlign: 'center' },
  link: { color: brand.accentBright, fontFamily: fonts.medium },
});
