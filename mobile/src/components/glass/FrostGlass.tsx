import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { GlassLayer, TargetBlur } from './GlassLayer';
import { NATIVE_LIQUID_GLASS } from './GlassSurface';
import { useBackgroundBlurTarget, type BlurTargetValue } from './BlurTargets';
import { useColors } from '@/theme/ThemeProvider';

/**
 * Desfoque do vidro fosco, no nível dos menus de vidro do iOS: intensidade baixa (no Android ela também é a
 * opacidade da cor do desfoque, então pouca cor por cima), raio bem grande (`intensidade / redução × 4` px, ~76 dp):
 * o que está atrás vira só manchas de cor; e saturação acima de 1, para essas manchas ficarem vivas em vez de
 * acinzentadas (o "vibrancy" do iOS).
 */
export const FROST_BLUR = { intensity: 50, reduction: 0.75, saturation: 1.8 } as const;

/**
 * O vidro da barra de abas: fosco e translúcido, com o que está atrás aparecendo desfocado. Usado na barra, nos
 * modais e nos botões e cartões que ficam sobre o mapa. Preenche o pai, que define o tamanho e o raio.
 *
 * Desfoca o alvo do fundo mais próximo (`BackgroundBlurTarget`, ex.: o mapa do Início) ou o alvo passado em
 * `target` (`null` desliga). No Android o desfoque só existe com um alvo; sem ele o vidro fica denso, para o
 * conteúdo continuar legível. No iOS 26+ usa o material nativo da Apple.
 */
export function FrostGlass({ radius, target }: { radius: number; target?: BlurTargetValue | null }) {
  const colors = useColors();
  const backdrop = useBackgroundBlurTarget();
  const source = target === undefined ? backdrop : (target ?? undefined);

  if (NATIVE_LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme={colors.scheme}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
    );
  }
  if (Platform.OS !== 'ios' && !source) return <GlassLayer radius={radius} fill={colors.control} />;
  return (
    <GlassLayer
      // O desfoque só lê o alvo ao montar: remonta quando o alvo fica pronto
      key={source?.key}
      radius={radius}
      tone="bar"
      blur={FROST_BLUR.intensity}
      blurReduction={FROST_BLUR.reduction}
      blurSaturation={FROST_BLUR.saturation}
      blurTarget={source?.target}
    />
  );
}

/**
 * Desfoque de tela inteira com o mesmo raio do vidro (o fundo atrás dos modais: a tela some em manchas de cor).
 * Sem alvo no Android não há o que desfocar: não desenha nada (fica só o véu de quem usa).
 */
export function FrostBackdrop({ target }: { target?: BlurTargetValue | null }) {
  const colors = useColors();
  if (Platform.OS !== 'ios' && !target) return null;
  return (
    <View key={target?.key} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      {target ? (
        <TargetBlur
          target={target.target}
          intensity={FROST_BLUR.intensity}
          reduction={FROST_BLUR.reduction}
          saturation={FROST_BLUR.saturation}
          // Sem a tinta branca/cinza por cima: só as manchas de cor vivas e o véu leve do modal, como no iOS
          tint={false}
        />
      ) : (
        <BlurView intensity={FROST_BLUR.intensity} tint={colors.scheme} style={StyleSheet.absoluteFill} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
