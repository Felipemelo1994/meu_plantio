import { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  type ImageStyle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

const logo = require('../../assets/images/logo.png');

const LOGO = 34;
const TRIGGER = 72; // quanto a lista precisa descer para atualizar
const HOLD = 64; // altura em que o logo fica girando enquanto atualiza
const MAX = 130; // limite do puxão (resiste como um elástico)
const TURN_MS = 850; // uma volta do logo
const MIN_SPIN_MS = TURN_MS; // os dados locais voltam na hora: o logo dá ao menos uma volta
const SPRING = { damping: 18, stiffness: 180, mass: 0.8 };

/**
 * O indicador de carregamento do app: o logo girando (o mesmo giro do puxar para atualizar), no lugar do círculo
 * do sistema. Verde do tema por padrão; `color` troca a cor (ex.: branco sobre o botão verde).
 */
export function LogoSpinner({ size = LOGO, color, style }: { size?: number; color?: string; style?: StyleProp<ImageStyle> }) {
  const colors = useColors();
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.set(withRepeat(withTiming(360, { duration: TURN_MS, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(spin);
  }, [spin]);
  const rotate = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));
  return (
    <Animated.Image
      source={logo}
      accessibilityRole="progressbar"
      accessibilityLabel="Carregando"
      style={[{ width: size, height: size, tintColor: color ?? colors.accentInk }, style, rotate]}
    />
  );
}

export type LogoRefreshScrollViewProps = ScrollViewProps & {
  refreshing: boolean;
  onRefresh: () => void;
};

/**
 * ScrollView com "puxar para atualizar" que mostra o logo do app (todo verde) no lugar do indicador do sistema:
 * puxando, a lista desce e o logo aparece girando com o dedo; soltando depois do ponto, ele gira enquanto atualiza.
 */
export function LogoRefreshScrollView({ refreshing, onRefresh, onScroll, style, children, ...props }: LogoRefreshScrollViewProps) {
  const styles = useStyles(makeStyles);
  const pull = useSharedValue(0); // quanto a lista desceu
  const spin = useSharedValue(0); // giro contínuo enquanto atualiza
  const atTop = useSharedValue(1); // a lista está no começo (só então o puxão conta)
  const base = useSharedValue(0); // posição do dedo quando a lista chegou ao começo
  const busy = useSharedValue(0); // atualizando: o dedo não mexe no logo
  const armed = useSharedValue(0); // passou do ponto de atualizar (avisa com uma vibração)
  // Soltou depois do ponto: o logo dá ao menos uma volta, mesmo que os dados voltem antes
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(holdTimer.current ?? undefined), []);
  // Também mostra o logo numa atualização começada por fora (sem puxar)
  const active = holding || refreshing;

  const tick = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
  }, []);
  const begin = useCallback(() => {
    setHolding(true);
    clearTimeout(holdTimer.current ?? undefined);
    holdTimer.current = setTimeout(() => setHolding(false), MIN_SPIN_MS);
    onRefresh();
  }, [onRefresh]);

  useEffect(() => {
    if (active) {
      busy.set(1);
      pull.set(withSpring(HOLD, SPRING));
      spin.set(0);
      spin.set(withRepeat(withTiming(360, { duration: TURN_MS, easing: Easing.linear }), -1, false));
      return;
    }
    if (!busy.value) return;
    // Sobe e some ainda girando; parado, libera o puxão de novo
    pull.set(
      withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }, (done) => {
        'worklet';
        if (!done) return;
        cancelAnimation(spin);
        spin.set(0);
        busy.set(0);
      }),
    );
  }, [active, busy, pull, spin]);

  const pan = usePanGesture({
    activeOffsetY: 10,
    failOffsetY: -6,
    failOffsetX: [-24, 24],
    onActivate: (e) => {
      'worklet';
      base.set(e.translationY);
      armed.set(0);
    },
    onUpdate: (e) => {
      'worklet';
      if (busy.value) return;
      // Lista ainda rolando para cima: o puxão só começa quando ela chega ao começo
      if (!atTop.value) {
        base.set(e.translationY);
        if (pull.value) pull.set(0);
        return;
      }
      const d = Math.max(0, e.translationY - base.value);
      const p = MAX * (1 - Math.exp(-d / 180));
      pull.set(p);
      const over = p >= TRIGGER ? 1 : 0;
      if (over !== armed.value) {
        armed.set(over);
        if (over) scheduleOnRN(tick);
      }
    },
    onDeactivate: () => {
      'worklet';
      if (busy.value) return;
      if (pull.value >= TRIGGER) {
        busy.set(1);
        scheduleOnRN(begin);
      } else {
        pull.set(withSpring(0, SPRING));
      }
    },
  });

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    atTop.set(e.nativeEvent.contentOffset.y <= 1 ? 1 : 0);
    onScroll?.(e);
  };

  const listStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));
  const logoStyle = useAnimatedStyle(() => {
    const p = pull.value;
    return {
      opacity: interpolate(p, [8, TRIGGER * 0.8], [0, 1], 'clamp'),
      transform: [
        { translateY: p / 2 - LOGO / 2 },
        { scale: interpolate(p, [0, TRIGGER], [0.55, 1], 'clamp') },
        // Gira com o dedo enquanto puxa; atualizando, o giro contínuo soma por cima
        { rotate: `${p * 2.6 + spin.value}deg` },
      ],
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <View style={[styles.root, style]}>
        <Animated.Image source={logo} pointerEvents="none" style={[styles.logo, logoStyle]} />
        <Animated.View style={[styles.root, listStyle]}>
          <ScrollView
            {...props}
            simultaneousWith={pan}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            overScrollMode="never"
            bounces={false}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  root: { flex: 1 },
  logo: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    width: LOGO,
    height: LOGO,
    tintColor: colors.accentInk,
  },
});
