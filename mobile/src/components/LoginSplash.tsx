import { createContext, useContext, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';
import { AmbientBackground } from '@/components/glass';
import { brand } from '@/theme/tokens';

/** O logo em duas camadas do mesmo tamanho: a espiral e as cinco folhas em volta (separadas de logo.png). */
const logoBody = require('../../assets/images/logo-body.png');
const logoLeaves = require('../../assets/images/logo-leaves.png');

const LOGO = 140;
const RING = 150;

/** Tempos da animação (ms). */
const T = {
  fadeIn: 240, // a cortina cobre o login
  body: 120, // a espiral começa a girar e crescer
  leaves: 320, // as folhas do logo se fecham em volta da espiral
  burst: 420, // folhinhas soltas saem de trás do logo
  ring: 460, // os anéis de brilho se expandem
  hold: 1550, // momento em que começa a saída
  out: 540, // a cortina some e revela a tela principal
};

/*
 * Segura a troca do login para a tela principal até a cortina cobrir a tela: a pilha nativa apaga a tela que sai
 * logo no começo da troca, e sem isso o login viraria preto antes da cortina aparecer.
 */
const SplashHoldContext = createContext(false);
export const SplashHoldProvider = SplashHoldContext.Provider;
/** Verdadeiro enquanto a animação ainda não cobriu a tela (o layout do login deve esperar para redirecionar). */
export function useSplashHold() {
  return useContext(SplashHoldContext);
}

/* ---------- Folhinhas que saem de trás do logo ---------- */

const LEAF_COLORS = ['#2E8B44', '#9BCF45', '#4FA84A', '#7CC04B'];

interface LeafSpec {
  angle: number; // direção (radianos)
  dist: number; // até onde voa
  size: number;
  spin: number; // quanto gira no voo (graus)
  delay: number; // atraso dentro do estouro (0 a 1)
  color: string;
}

/** Doze folhas em volta do logo, com variação fixa (a animação é sempre a mesma). */
const LEAVES: LeafSpec[] = Array.from({ length: 12 }, (_, i) => {
  const jitter = [0.12, -0.2, 0.05, 0.18, -0.1, 0.22, -0.16, 0.08, -0.05, 0.15, -0.22, 0.1][i];
  return {
    angle: (i / 12) * Math.PI * 2 - Math.PI / 2 + jitter,
    dist: 118 + ((i * 37) % 70),
    size: 15 + ((i * 7) % 12),
    spin: (i % 2 ? 1 : -1) * (110 + ((i * 53) % 160)),
    delay: ((i * 5) % 6) * 0.025,
    color: LEAF_COLORS[i % LEAF_COLORS.length],
  };
});

function BurstLeaf({ p, leaf }: { p: SharedValue<number>; leaf: LeafSpec }) {
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (p.value - leaf.delay) / (1 - leaf.delay)));
    const e = 1 - (1 - t) * (1 - t) * (1 - t); // sai rápido e desacelera
    const x = Math.cos(leaf.angle) * leaf.dist * e;
    const y = Math.sin(leaf.angle) * leaf.dist * e + 64 * t * t; // e cai de leve, como folha solta
    return {
      opacity: interpolate(t, [0, 0.1, 0.65, 1], [0, 1, 0.9, 0]),
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${(leaf.angle * 180) / Math.PI + 90 + leaf.spin * t}deg` },
        { scale: interpolate(t, [0, 0.3, 1], [0.3, 1, 0.8]) },
      ],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.leaf, { width: leaf.size, height: leaf.size }, style]}>
      <Svg width={leaf.size} height={leaf.size} viewBox="-12 -12 24 24">
        <Path d="M0 -11 C7 -6 7 6 0 11 C-7 6 -7 -6 0 -11 Z" fill={leaf.color} />
        <Path d="M0 -8 L0 9" stroke="rgba(0,0,0,0.22)" strokeWidth={1.2} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

/**
 * Animação de boas-vindas depois do login: a espiral do logo entra girando e crescendo com uma mola, as cinco
 * folhas do logo se fecham em volta dela vindo de fora, folhinhas soltas estouram de trás do logo e caem
 * girando, e dois anéis de brilho se expandem. Então o logo avança um pouco e tudo some, revelando a tela
 * principal (que vai carregando por trás). Com "reduzir movimento" ligado, é só um fade curto.
 */
export function LoginSplash({ onCovered, onDone }: { onCovered: () => void; onDone: () => void }) {
  const reduce = useReducedMotion();
  const curtain = useSharedValue(0);
  const body = useSharedValue(0);
  const leaves = useSharedValue(0);
  const burst = useSharedValue(0);
  const ring = useSharedValue(0);
  const leave = useSharedValue(0);

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    curtain.value = withTiming(1, { duration: T.fadeIn, easing: ease }, (done) => done && scheduleOnRN(onCovered));
    if (reduce) {
      body.value = withTiming(1, { duration: 300 });
      leaves.value = withTiming(1, { duration: 300 });
      leave.value = withDelay(800, withTiming(1, { duration: 350 }, (done) => done && scheduleOnRN(onDone)));
      return;
    }
    body.value = withDelay(T.body, withSpring(1, { damping: 14, stiffness: 120, mass: 1 }));
    leaves.value = withDelay(T.leaves, withSpring(1, { damping: 13, stiffness: 140, mass: 0.9 }));
    burst.value = withDelay(T.burst, withTiming(1, { duration: 1500, easing: Easing.linear }));
    ring.value = withDelay(T.ring, withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }));
    leave.value = withDelay(
      T.hold,
      withTiming(1, { duration: T.out, easing: Easing.inOut(Easing.cubic) }, (done) => done && scheduleOnRN(onDone)),
    );
  }, [curtain, body, leaves, burst, ring, leave, reduce, onCovered, onDone]);

  // A cortina (fundo do app) entra por cima do login e sai revelando a tela principal
  const curtainStyle = useAnimatedStyle(() => ({ opacity: curtain.value * (1 - leave.value) }));

  // Na saída, espiral e folhas avançam juntas
  const exitScale = () => {
    'worklet';
    return interpolate(leave.value, [0, 1], [1, 1.35]);
  };

  const bodyStyle = useAnimatedStyle(() => ({
    opacity: interpolate(body.value, [0, 0.4], [0, 1], 'clamp'),
    transform: [
      { scale: interpolate(body.value, [0, 1], [reduce ? 1 : 0.35, 1]) * exitScale() },
      { rotate: `${interpolate(body.value, [0, 1], [reduce ? 0 : -220, 0])}deg` },
    ],
  }));

  // As folhas do logo vêm de fora (maiores) girando no sentido contrário e se encaixam no lugar
  const leavesStyle = useAnimatedStyle(() => ({
    opacity: interpolate(leaves.value, [0, 0.35], [0, 1], 'clamp'),
    transform: [
      { scale: interpolate(leaves.value, [0, 1], [reduce ? 1 : 1.9, 1]) * exitScale() },
      { rotate: `${interpolate(leaves.value, [0, 1], [reduce ? 0 : 75, 0])}deg` },
    ],
  }));

  // Halo verde atrás do logo: cresce junto com a espiral
  const haloStyle = useAnimatedStyle(() => ({
    opacity: interpolate(body.value, [0, 1], [0, 1], 'clamp') * 0.9,
    transform: [{ scale: interpolate(body.value, [0, 1], [0.5, 1]) * exitScale() }],
  }));

  // Dois anéis que se expandem e somem, o segundo um pouco atrás do primeiro
  const ring1 = useAnimatedStyle(() => ({
    opacity: interpolate(ring.value, [0, 0.15, 1], [0, 0.5, 0]),
    transform: [{ scale: interpolate(ring.value, [0, 1], [0.7, 2.4]) }],
  }));
  const ring2 = useAnimatedStyle(() => {
    const v = Math.max(0, ring.value - 0.18) / 0.82;
    return {
      opacity: interpolate(v, [0, 0.15, 1], [0, 0.35, 0]),
      transform: [{ scale: interpolate(v, [0, 1], [0.7, 2.0]) }],
    };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, curtainStyle]} pointerEvents="auto" accessibilityLabel="Entrando no MeuPlantio">
      <AmbientBackground glow="strong">
        <View style={styles.center}>
          <Animated.View style={[styles.halo, haloStyle]} />
          <Animated.View style={[styles.ring, ring1]} />
          <Animated.View style={[styles.ring, ring2]} />
          {/* As folhinhas saem de trás do logo */}
          {reduce ? null : LEAVES.map((leaf, i) => <BurstLeaf key={i} p={burst} leaf={leaf} />)}
          <Animated.Image source={logoBody} style={[styles.logo, bodyStyle]} />
          <Animated.Image source={logoLeaves} style={[styles.logo, leavesStyle]} />
        </View>
      </AmbientBackground>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { position: 'absolute', width: LOGO, height: LOGO },
  leaf: { position: 'absolute' },
  halo: {
    position: 'absolute',
    width: LOGO * 1.9,
    height: LOGO * 1.9,
    borderRadius: LOGO,
    backgroundColor: 'rgba(126,217,87,0.10)',
  },
  ring: {
    position: 'absolute',
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 2,
    borderColor: brand.greenLight,
  },
});
