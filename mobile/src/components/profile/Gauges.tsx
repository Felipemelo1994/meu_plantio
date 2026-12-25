import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { brand, fonts, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

/** Tamanho dos três medidores do perfil. */
export const GAUGE = 104;
const EASE = Easing.out(Easing.cubic);
const clamp = (n: number) => (Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0);

/** Número no meio do medidor, com uma unidade menor ao lado (ex.: "48%"). */
function Value({ value, unit }: { value: string; unit?: string }) {
  const styles = useStyles(makeStyles);
  return (
    <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
      {value}
      {unit ? <Text style={styles.unit}>{unit}</Text> : null}
    </Text>
  );
}

const TICKS = 44;

/**
 * Mostrador de tracinhos em volta do número: os acesos (do alto, no sentido horário) mostram `fraction`.
 * No perfil: plantas do usuário em relação às do núcleo.
 */
export function TickDial({ value, unit, fraction }: { value: string; unit?: string; fraction: number }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const lit = Math.round(clamp(fraction) * TICKS);
  const c = GAUGE / 2;
  const appear = useSharedValue(0);
  useEffect(() => {
    appear.set(withTiming(1, { duration: 700, easing: EASE }));
  }, [appear]);
  // Entra girando um pouco e acendendo
  const style = useAnimatedStyle(() => ({ opacity: appear.value, transform: [{ rotate: `${(1 - appear.value) * -40}deg` }] }));

  return (
    <View style={styles.gauge}>
      <Animated.View style={[StyleSheet.absoluteFill, style]}>
        <Svg width={GAUGE} height={GAUGE}>
          {Array.from({ length: TICKS }, (_, i) => {
            const a = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
            const on = i < lit;
            return (
              <Line
                key={i}
                x1={c + Math.cos(a) * (c - 2)}
                y1={c + Math.sin(a) * (c - 2)}
                x2={c + Math.cos(a) * (c - (on ? 13 : 10))}
                y2={c + Math.sin(a) * (c - (on ? 13 : 10))}
                stroke={on ? colors.accentInk : colors.ink(0.16)}
                strokeOpacity={on ? 0.45 + 0.55 * (i / Math.max(lit, 1)) : 1}
                strokeWidth={2.4}
                strokeLinecap="round"
              />
            );
          })}
        </Svg>
      </Animated.View>
      <Value value={value} unit={unit} />
    </View>
  );
}

/**
 * Círculo que "enche" com uma onda que se move devagar: o nível mostra `fraction`.
 * No perfil: das plantas do usuário, quantas ele adubou.
 */
export function WaveGauge({ value, unit, fraction }: { value: string; unit?: string; fraction: number }) {
  const styles = useStyles(makeStyles);
  const level = useSharedValue(0);
  const drift = useSharedValue(0);
  useEffect(() => {
    level.set(withDelay(150, withTiming(clamp(fraction), { duration: 900, easing: EASE })));
  }, [fraction, level]);
  useEffect(() => {
    drift.set(withRepeat(withTiming(1, { duration: 3600, easing: Easing.linear }), -1, false));
  }, [drift]);
  // A onda tem o dobro da largura do círculo e desliza um período inteiro: o laço fica contínuo
  const waveStyle = useAnimatedStyle(() => ({
    // Com nível zero a crista da onda (8px) fica abaixo do círculo, sem aparecer
    transform: [{ translateY: (GAUGE + 10) * (1 - level.value) - 8 }, { translateX: -drift.value * GAUGE }],
  }));

  const w = GAUGE;
  const wave = `M0 8 Q ${w / 4} 0 ${w / 2} 8 T ${w} 8 T ${(w * 3) / 2} 8 T ${w * 2} 8 V ${w + 16} H 0 Z`;
  return (
    <View style={styles.gauge}>
      <View style={styles.waveCircle}>
        <Animated.View style={[styles.wave, waveStyle]}>
          <Svg width={w * 2} height={w + 16}>
            <Defs>
              <LinearGradient id="wave" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#F2B347" />
                <Stop offset="0.45" stopColor="#B8661F" />
                <Stop offset="1" stopColor="#3A2410" />
              </LinearGradient>
            </Defs>
            <Path d={wave} fill="url(#wave)" />
          </Svg>
        </Animated.View>
      </View>
      <Value value={value} unit={unit} />
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const ARC_DEG = 300;

/**
 * Arco aberto embaixo (como um velocímetro), preenchido até `fraction` com um degradê verde.
 * No perfil: plantas do usuário com o adubamento em dia.
 */
export function ArcGauge({ value, unit, fraction }: { value: string; unit?: string; fraction: number }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const stroke = 8;
  const r = GAUGE / 2 - stroke / 2 - 2;
  const circ = 2 * Math.PI * r;
  const arc = (circ * ARC_DEG) / 360;
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withDelay(250, withTiming(clamp(fraction), { duration: 900, easing: EASE })));
  }, [fraction, progress]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: arc * (1 - progress.value) }));
  // Começa embaixo à esquerda: a abertura do arco fica centrada embaixo
  const rotation = 90 + (360 - ARC_DEG) / 2;

  return (
    <View style={styles.gauge}>
      <Svg width={GAUGE} height={GAUGE} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="arc" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={brand.accentDeep} />
            <Stop offset="0.6" stopColor={brand.accent} />
            <Stop offset="1" stopColor={colors.accentInk} />
          </LinearGradient>
        </Defs>
        <Circle
          cx={GAUGE / 2}
          cy={GAUGE / 2}
          r={r}
          stroke={colors.ink(0.1)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arc} ${circ}`}
          fill="none"
          rotation={rotation}
          origin={`${GAUGE / 2}, ${GAUGE / 2}`}
        />
        <AnimatedCircle
          cx={GAUGE / 2}
          cy={GAUGE / 2}
          r={r}
          stroke="url(#arc)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arc} ${circ}`}
          animatedProps={animatedProps}
          fill="none"
          rotation={rotation}
          origin={`${GAUGE / 2}, ${GAUGE / 2}`}
        />
      </Svg>
      <Value value={value} unit={unit} />
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  gauge: { width: GAUGE, height: GAUGE, alignItems: 'center', justifyContent: 'center' },
  value: {
    maxWidth: GAUGE - 28,
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 30,
    lineHeight: 38,
    textShadowColor: colors.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  unit: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink(0.6) },
  waveCircle: {
    ...StyleSheet.absoluteFill,
    borderRadius: GAUGE / 2,
    overflow: 'hidden',
    backgroundColor: colors.ink(0.05),
    borderWidth: 1,
    borderColor: colors.ink(0.12),
  },
  wave: { position: 'absolute', left: 0, top: 0 },
});
