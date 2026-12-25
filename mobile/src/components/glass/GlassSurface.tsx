import type { ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { GlassLayer, type GlassTone } from './GlassLayer';
import type { BlurTargetRef } from './BlurTargets';
import { radius as r } from '@/theme/tokens';
import { useColors } from '@/theme/ThemeProvider';

/** iOS 26+: usa o material Liquid Glass nativo da Apple. Demais plataformas: Liquid Glass simulado (`GlassLayer`). */
export const NATIVE_LIQUID_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

export interface GlassSurfaceProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** Mais opaco: usado em modais, onde o texto precisa de contraste. */
  strong?: boolean;
  /** Reage ao toque (só tem efeito no Liquid Glass nativo). */
  interactive?: boolean;
  /** Cor que tinge o vidro. */
  tintColor?: string;
  /** "clear" deixa o fundo mais visível. */
  variant?: 'regular' | 'clear';
  /** Sem sombra: para itens aninhados dentro de outra superfície. */
  flat?: boolean;
  /** Alvo de desfoque real no Android (ex.: a raiz do app, para modais). Com ele, o vidro `strong` fica translúcido. */
  blurTarget?: BlurTargetRef;
  /** Muda quando o alvo fica pronto, para remontar o desfoque. */
  blurKey?: string;
}

/** Cartão de vidro Liquid Glass: translúcido, com borda clara e reflexos de luz no topo e na base. */
export function GlassSurface({
  children,
  style,
  radius = r.lg,
  strong,
  interactive,
  tintColor,
  variant = 'regular',
  flat,
  blurTarget,
  blurKey,
}: GlassSurfaceProps) {
  const colors = useColors();
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  // Sombra só no iOS: no Android a `elevation` atrás de algo translúcido aparece como mancha cinza
  const shadow =
    flat || Platform.OS !== 'ios'
      ? null
      : { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } };

  if (NATIVE_LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle={variant}
        isInteractive={interactive}
        tintColor={tintColor ?? (strong ? colors.glassTint : undefined)}
        colorScheme={colors.scheme}
        style={[shape, style]}
      >
        {children}
      </GlassView>
    );
  }

  // Com alvo de desfoque, o vidro denso dos modais vira translúcido como a barra de abas
  const blurred = strong && !!blurTarget;
  const tone: GlassTone = blurred ? 'modal' : strong ? 'strong' : variant === 'clear' || flat ? 'clear' : 'regular';
  return (
    <View style={[shape, shadow, style]}>
      <GlassLayer
        key={blurKey}
        radius={radius}
        tone={tone}
        fill={tintColor ? [tintColor, tintColor] : undefined}
        blur={blurred ? 14 : strong ? 40 : 30}
        blurTarget={blurTarget}
      />
      {children}
    </View>
  );
}
