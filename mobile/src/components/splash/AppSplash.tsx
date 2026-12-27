import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ART, BRUSH_LENGTH, HEAD, LEAVES } from './logoArt';
import { LogoBrush, LogoLeaf } from './LogoParts';

const logoFull = require('../../../assets/images/logo.png');
/**
 * A paisagem do fundo, redesenhada da gravura em traço de dois verdes (a mesma do site,
 * web/src/assets/splash/splash-bg.webp). Já vem recortada para o app, que só roda em pé: centrada a 47% da
 * largura, com as árvores em volta do logo e a casa de palafita aparecendo à direita dele.
 */
const backdropImage = require('../../../assets/images/splash-bg.png');

/** Lado do logo na tela (dp) e a escala da arte original para a tela. */
const LOGO = 150;
const U = LOGO / ART;
/** Folga em volta do logo: o desfoque do mergulho se espalha sem ser cortado na borda da camada. */
const PAD = LOGO / 2;
const STAGE = LOGO + PAD * 2;
/** Ponta de dentro da espiral, no palco: a câmera mergulha nela. */
const HX = PAD + HEAD.x * U;
const HY = PAD + HEAD.y * U;

/**
 * Fundo da abertura: o mesmo preto da splash nativa, para a troca entre as duas não aparecer. A paisagem surge
 * sobre ele assim que carrega.
 */
const BLACK = '#000000';
/** Quanto tempo a paisagem do fundo leva para surgir do preto. */
const BACKDROP_FADE_MS = 600;

/*
 * Linha do tempo (ms), contada depois que a tela já está coberta (a mesma do site). Um instante de tela vazia,
 * o pincel desenhando o logo do miolo para fora num ritmo quase constante enquanto a câmera se aproxima devagar,
 * as folhas brotando quando a última volta passa por elas, o logo gira de leve, a câmera mergulha no centro da
 * espiral (desfocando e sumindo, cada vez mais rápido) e a tela do app surge por baixo, ainda desfocada e um
 * pouco menor.
 */
const T = {
  shadow: [0, 450], // a sombra em volta do logo escurece o fundo antes do pincel ganhar corpo
  draw: [80, 1700], // o pincel desenha o logo, do miolo para fora
  fill: [1700, 160], // garante os últimos pixels que o pincel não alcança (imperceptível)
  leaf: 420, // duração do broto de cada folha (começa quando o pincel passa por ela)
  push: [300, 1850], // aproximação lenta (1 -> 1,2)
  tilt: [1600, 950], // giro leve no fim do desenho e no mergulho
  zoom: [2150, 380], // mergulho no centro da espiral
  fade: [2310, 220], // o logo some durante o mergulho
  reveal: [2410, 540], // a tela do app aparece
} as const;
const TOTAL = T.reveal[0] + T.reveal[1];

/** Com "reduzir movimento": o logo pronto aparece e some com fades curtos. */
const T_REDUCED = { logoIn: [0, 250], logoOut: [850, 250], reveal: [950, 400] } as const;
const TOTAL_REDUCED = T_REDUCED.reveal[0] + T_REDUCED.reveal[1];

/** Quanto tempo a cortina leva para cobrir o login antes da animação (depois de entrar). */
const COVER_MS = 240;
/** Espera máxima pela imagem do logo antes de começar mesmo assim. */
const IMAGE_WAIT_MS = 600;

/* ---------- Curvas ---------- */

/** Progresso (0 a 1) de uma etapa [início, duração] no instante t. */
function span(t: number, [start, duration]: readonly [number, number]) {
  'worklet';
  return Math.min(1, Math.max(0, (t - start) / duration));
}
function easeInOutCubic(x: number) {
  'worklet';
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}
function easeInOutQuad(x: number) {
  'worklet';
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}
function easeInOutSine(x: number) {
  'worklet';
  return -(Math.cos(Math.PI * x) - 1) / 2;
}
/** O pincel: arranca suave, segue quase constante e assenta no fim. */
const easeDraw = Easing.bezierFn(0.45, 0.04, 0.3, 1);

/** Instante (ms) em que o pincel chega a uma fração do caminho: é quando a folha daquele ponto brota. */
function drawTimeAt(fraction: number) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (easeDraw(mid) < fraction) lo = mid;
    else hi = mid;
  }
  return T.draw[0] + T.draw[1] * hi;
}

/**
 * Chama `cb` quando o app terminar de montar por baixo da abertura: o JS fica ocioso e mais alguns quadros
 * passam (cada um espera o anterior ser desenhado). Começar antes faria a animação engasgar, porque montar e
 * desenhar a tela inicial pela primeira vez ocupa a thread de UI.
 */
function whenSettled(cb: () => void, frames = 3) {
  const next = (left: number) => requestAnimationFrame(() => (left > 1 ? next(left - 1) : cb()));
  requestIdleCallback(() => next(frames), { timeout: 1500 });
}

/* ---------- Contexto ---------- */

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

/**
 * Envolve o app inteiro: enquanto a abertura revela a tela (`reveal` de 0 a 1), o conteúdo cresce de 94% para
 * 100% e o desfoque some. Fora da revelação fica em 1, sem transformação nem desfoque.
 */
export function SplashStage({ reveal, children }: { reveal: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const p = reveal.value;
    // Em 0 a tela ainda está coberta: sem desfoque, para não gastar a GPU com o que ninguém vê
    const blur = p > 0 && p < 1 ? 10 * (1 - p) : 0;
    return { transform: [{ scale: 0.94 + 0.06 * p }], filter: [{ blur }] };
  });
  return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>;
}

/* ---------- Logo ---------- */

const LEAF_START = LEAVES.map((leaf) => drawTimeAt(leaf.at));

/**
 * Sombra em volta do logo: escurece a paisagem logo atrás dele (verde sobre verde, sem ela o logo se perde).
 * Ocupa o palco inteiro, o dobro do logo, forte até a borda do logo e sumindo suave até a borda do palco.
 */
const SHADOW_GRADIENT =
  'radial-gradient(circle closest-side at 50% 51%, rgba(0, 0, 0, 0.78) 0%, rgba(0, 0, 0, 0.7) 38%, ' +
  'rgba(0, 0, 0, 0.5) 55%, rgba(0, 0, 0, 0.22) 75%, rgba(0, 0, 0, 0.06) 90%, rgba(0, 0, 0, 0) 100%)';

/**
 * O logo animado, sem troca de imagem: um pincel percorre a faixa verde da espiral do miolo para fora e revela
 * o próprio logo por onde passa (uma máscara sobre logo-body.png). As folhas brotam em volta e o conjunto mergulha.
 */
function Mark({ t, onReady }: { t: SharedValue<number>; onReady: () => void }) {
  const reach = useDerivedValue(() => easeDraw(span(t.value, T.draw)) * BRUSH_LENGTH);
  const fill = useDerivedValue(() => span(t.value, T.fill));

  // Câmera: aproximação lenta, giro leve e o mergulho no centro da espiral (acelerando, desfocando e sumindo)
  const stageStyle = useAnimatedStyle(() => {
    const v = t.value;
    const push = 1 + 0.2 * easeInOutQuad(span(v, T.push));
    const z = span(v, T.zoom);
    const dive = 1 + 5 * z * z * z;
    const f = span(v, T.fade);
    return {
      opacity: 1 - f * f,
      transform: [{ scale: push * dive }, { rotate: `${10 * easeInOutSine(span(v, T.tilt))}deg` }],
      filter: [{ blur: 16 * z * z }],
    };
  });
  const shadowStyle = useAnimatedStyle(() => ({ opacity: easeInOutQuad(span(t.value, T.shadow)) }));

  return (
    <Animated.View style={[styles.stage, stageStyle]}>
      <Animated.View style={[styles.shadow, shadowStyle]} pointerEvents="none" />
      <View style={styles.logo}>
        <LogoBrush size={LOGO} reach={reach} fill={fill} onLoad={onReady} />
      </View>
      <View style={styles.logo} pointerEvents="none">
        {LEAVES.map((leaf, i) => (
          <LogoLeaf key={leaf.x} leaf={leaf} size={LOGO} clock={t} from={LEAF_START[i]} duration={T.leaf} />
        ))}
      </View>
    </Animated.View>
  );
}

/* ---------- Fundo ---------- */

/**
 * A paisagem atrás do logo, escurecida (mais no centro) para o logo se destacar. Surge do preto quando carrega e
 * acompanha a câmera bem menos que o logo, como algo mais distante: aproxima um pouco e avança no mergulho.
 * Com "reduzir movimento" fica parada.
 */
function Backdrop({ t, reduce }: { t: SharedValue<number>; reduce: boolean }) {
  const shown = useSharedValue(0);
  const onLoad = useCallback(() => {
    shown.set(
      withTiming(1, { duration: BACKDROP_FADE_MS, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }),
    );
  }, [shown]);

  const style = useAnimatedStyle(() => {
    if (reduce) return { opacity: shown.value };
    const v = t.value;
    const z = span(v, T.zoom);
    const scale = (1 + 0.05 * easeInOutQuad(span(v, T.push))) * (1 + 0.15 * z * z * z);
    return { opacity: shown.value, transform: [{ scale }] };
  });

  return (
    <>
      <Animated.View style={[styles.cover, style]} pointerEvents="none">
        <Image source={backdropImage} style={styles.cover} resizeMode="cover" fadeDuration={0} onLoad={onLoad} />
      </Animated.View>
      <View style={styles.scrim} pointerEvents="none" />
    </>
  );
}

/* ---------- Abertura ---------- */

export type SplashMode = 'launch' | 'login';

/**
 * Abertura do app, ao abrir e logo depois de entrar. Ao abrir, começa já cobrindo a tela (no lugar da splash
 * nativa, que é só o fundo preto); depois de entrar, a cortina cobre o login primeiro. Então o pincel desenha o
 * logo sobre a paisagem do fundo, a câmera mergulha nele e a tela do app aparece por baixo (`reveal`).
 * Com "reduzir movimento" ligado, o logo pronto só aparece e some.
 */
export function AppSplash({
  mode,
  reveal,
  onCovered,
  onDone,
}: {
  mode: SplashMode;
  reveal: SharedValue<number>;
  onCovered?: () => void;
  onDone: () => void;
}) {
  const reduce = useReducedMotion();
  const total = reduce ? TOTAL_REDUCED : TOTAL;
  const revealSpan = reduce ? T_REDUCED.reveal : T.reveal;
  const t = useSharedValue(0);
  const cover = useSharedValue(mode === 'launch' ? 1 : 0);
  const started = useRef(false);

  // O relógio da animação: tudo é calculado a partir dele, então as etapas ficam sempre em sincronia
  const run = useCallback(() => {
    if (started.current) return;
    started.current = true;
    // Com "reduzir movimento" a tela do app só aparece, sem crescer nem desfocar
    if (!reduce) reveal.set(0);
    t.set(
      withTiming(
        total,
        { duration: total, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
        (done) => done && scheduleOnRN(onDone),
      ),
    );
  }, [reveal, t, total, reduce, onDone]);

  // A imagem do logo carrega no primeiro desenho: o pincel só começa com ela pronta (ou depois de uma espera
  // curta), para o logo não surgir pela metade
  const imageReady = useRef(false);
  const waitingImage = useRef<(() => void) | null>(null);
  const onImageReady = useCallback(() => {
    imageReady.current = true;
    waitingImage.current?.();
    waitingImage.current = null;
  }, []);
  const begin = useCallback(() => {
    if (reduce || imageReady.current) return run();
    waitingImage.current = run;
    setTimeout(onImageReady, IMAGE_WAIT_MS);
  }, [reduce, run, onImageReady]);

  // Depois de entrar: a cortina cobre o login, a tela principal monta por baixo e só então a animação começa
  const beginWhenSettled = useCallback(() => whenSettled(begin), [begin]);
  useEffect(() => {
    if (mode !== 'login') return;
    cover.set(
      withTiming(1, { duration: COVER_MS, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never }, (done) => {
        if (!done) return;
        if (onCovered) scheduleOnRN(onCovered);
        scheduleOnRN(beginWhenSettled);
      }),
    );
  }, [mode, cover, onCovered, beginWhenSettled]);

  // Se a abertura sair antes do fim, a tela do app não fica presa menor e desfocada
  useEffect(() => () => reveal.set(1), [reveal]);

  // Ao abrir: esta tela já cobre tudo, então a splash nativa (preta, como esta) sai logo. Enquanto ela está na
  // tela o Android não desenha o app, e o primeiro quadro do app inteiro é pesado: a animação só começa depois
  // dele, com o app já montado por baixo.
  const waiting = useRef(false);
  const onLayout = () => {
    if (mode !== 'launch' || waiting.current) return;
    waiting.current = true;
    requestAnimationFrame(() => {
      SplashScreen.hideAsync()
        .catch(() => {})
        .finally(beginWhenSettled);
    });
  };

  useAnimatedReaction(
    () => t.value,
    (v) => {
      if (v > 0 && !reduce) reveal.set(easeInOutCubic(span(v, revealSpan)));
    },
  );

  const curtainStyle = useAnimatedStyle(() => ({
    opacity: cover.value * (1 - easeInOutCubic(span(t.value, revealSpan))),
  }));

  const reducedStyle = useAnimatedStyle(() => ({
    opacity: easeInOutQuad(span(t.value, T_REDUCED.logoIn)) * (1 - easeInOutQuad(span(t.value, T_REDUCED.logoOut))),
  }));

  return (
    <Animated.View
      style={[styles.curtain, curtainStyle]}
      onLayout={onLayout}
      accessible
      accessibilityLabel={mode === 'launch' ? 'Abrindo o Meu Plantio' : 'Entrando no Meu Plantio'}
    >
      <Backdrop t={t} reduce={reduce} />
      {reduce ? (
        <Animated.View style={[styles.stage, reducedStyle]}>
          <View style={styles.shadow} pointerEvents="none" />
          <Image source={logoFull} style={styles.logo} />
        </Animated.View>
      ) : (
        <Mark t={t} onReady={onImageReady} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  curtain: { ...StyleSheet.absoluteFill, backgroundColor: BLACK, alignItems: 'center', justifyContent: 'center' },
  cover: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  // Escurece a paisagem toda e mais um pouco atrás do logo (verde sobre verde, sem isso o logo se perderia)
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.45) 0%, rgba(0, 0, 0, 0) 62%)',
  },
  stage: { width: STAGE, height: STAGE, transformOrigin: [HX, HY, 0] },
  logo: { position: 'absolute', left: PAD, top: PAD, width: LOGO, height: LOGO },
  shadow: { ...StyleSheet.absoluteFill, backgroundImage: SHADOW_GRADIENT },
});
