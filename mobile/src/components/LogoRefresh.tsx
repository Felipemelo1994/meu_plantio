import { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ScrollView as RNScrollView,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
  withDecay,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { LogoBloom } from '@/components/splash/LogoParts';
import { useColors } from '@/theme/ThemeProvider';

const LOGO = 34;
const BLOOM = 44; // lado da flor do puxar para atualizar
const TRIGGER = 76; // quanto a lista precisa descer para atualizar (a flor fica completa aqui)
const HOLD = 64; // altura em que a flor fica girando enquanto atualiza
const MAX = 130; // limite do puxão (resiste como um elástico)
const TURN_MS = 850; // uma volta da flor
const FORM_MS = 900; // a flor do carregamento se forma ao aparecer
const MIN_SPIN_MS = TURN_MS; // os dados locais voltam na hora: a flor dá ao menos uma volta
const SPRING = { damping: 18, stiffness: 180, mass: 0.8 };
/** A flor gira em volta do centro da espiral (um pouco abaixo do centro da imagem). */
const SPIN_ORIGIN: ViewStyle['transformOrigin'] = ['50%', '53.6%', 0];

/**
 * O indicador de carregamento do app, a mesma flor do puxar para atualizar: ao aparecer, ela se forma do miolo para
 * fora (o pincel desenha a espiral e as folhas brotam) já girando, e segue girando enquanto carrega. Verde do tema
 * por padrão; `color` troca a cor (ex.: branco sobre o botão verde).
 */
export function LogoSpinner({ size = LOGO, color, style }: { size?: number; color?: string; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const progress = useSharedValue(0);
  const spin = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(1, { duration: FORM_MS, easing: Easing.out(Easing.quad) }));
    spin.set(withRepeat(withTiming(360, { duration: TURN_MS, easing: Easing.linear }), -1, false));
    return () => {
      cancelAnimation(progress);
      cancelAnimation(spin);
    };
  }, [progress, spin]);
  const rotate = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));
  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel="Carregando"
      style={[{ width: size, height: size, transformOrigin: SPIN_ORIGIN }, style, rotate]}
    >
      <LogoBloom progress={progress} size={size} color={color ?? colors.accentInk} />
    </Animated.View>
  );
}

/**
 * Liga a lista a uma folha arrastável (a da tela principal). Com a folha abaixo do topo, arrastar a lista move a
 * folha: para cima ela sobe até o topo e, no mesmo arrasto, a lista continua rolando dali; para baixo, a lista
 * volta ao começo e a folha desce. Com a folha no topo, a lista rola sozinha e, já no começo dela, puxar para
 * baixo atualiza (com espaço para o puxão inteiro). Para baixar a folha de lá, arrasta-se o traço do topo dela.
 */
export interface SheetLink {
  /** Topo da folha na tela (px), animado. */
  y: SharedValue<number>;
  /** Topo da folha toda aberta. */
  top: number;
  /** Posição mais baixa da folha (passando dela, resiste). */
  bottom: number;
  /** A folha está toda aberta (estado da tela): só então a lista rola sozinha. */
  open: boolean;
  /** Solta a folha arrastada pela lista: ela escolhe a posição pelo embalo do dedo (worklet). */
  settle: (velocityY: number) => void;
}

export type LogoRefreshScrollViewProps = ScrollViewProps & {
  refreshing: boolean;
  onRefresh: () => void;
  sheet?: SheetLink;
};

/**
 * ScrollView com "puxar para atualizar" que mostra o logo do app se formando, no lugar do indicador do sistema:
 * puxando, a lista desce e a flor se desenha do miolo para fora; recuando sem soltar, ela se desfaz pelo mesmo
 * caminho; soltando com ela completa, a flor gira enquanto atualiza.
 */
export function LogoRefreshScrollView({
  refreshing,
  onRefresh,
  sheet,
  onLayout,
  onContentSizeChange,
  style,
  children,
  ...props
}: LogoRefreshScrollViewProps) {
  const colors = useColors();
  const listRef = useAnimatedRef<RNScrollView>();
  const scroll = useScrollOffset(listRef); // posição da lista, lida na thread de UI
  const viewH = useSharedValue(0);
  const contentH = useSharedValue(0);

  const pull = useSharedValue(0); // quanto a lista desceu
  const spin = useSharedValue(0); // giro contínuo enquanto atualiza
  const busy = useSharedValue(0); // atualizando: o dedo não mexe na flor
  const armed = useSharedValue(0); // passou do ponto de atualizar (avisa com uma vibração)

  // O arrasto atual
  const lead = useSharedValue(0); // 1: a folha conduz (o arrasto começou com ela abaixo do topo)
  const base = useSharedValue(0); // posição do dedo de onde o arrasto conta
  const startY = useSharedValue(0); // topo da folha no começo do arrasto
  const startScroll = useSharedValue(0); // posição da lista no começo do arrasto
  const target = useSharedValue(0); // posição da lista mandada pelo arrasto (ou pelo embalo depois dele)
  const drive = useSharedValue(0); // 1: a lista segue `target`

  // Soltou depois do ponto: a flor dá ao menos uma volta, mesmo que os dados voltem antes
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(holdTimer.current ?? undefined), []);
  // Também mostra a flor numa atualização começada por fora (sem puxar)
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

  // A lista conduzida pelo arrasto (com a folha) ou pelo embalo depois dele
  useAnimatedReaction(
    () => (drive.value ? target.value : -1),
    (v) => {
      if (v >= 0) scrollTo(listRef, 0, v, false);
    },
  );

  const maxScroll = () => {
    'worklet';
    return Math.max(0, contentH.value - viewH.value);
  };
  // Puxão para atualizar: `d` é quanto o dedo desceu com a lista no começo
  const setPull = (d: number) => {
    'worklet';
    if (busy.value) return;
    const p = MAX * (1 - Math.exp(-d / 180));
    pull.set(p);
    const over = p >= TRIGGER ? 1 : 0;
    if (over !== armed.value) {
      armed.set(over);
      if (over) scheduleOnRN(tick);
    }
  };

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-24, 24],
    onBegin: () => {
      'worklet';
      // Um toque novo segura a lista onde ela está (para o embalo de antes)
      if (drive.value) {
        cancelAnimation(target);
        drive.set(0);
      }
    },
    onActivate: (e) => {
      'worklet';
      base.set(e.translationY);
      armed.set(0);
      startScroll.set(scroll.value);
      const leading = sheet ? sheet.y.value > sheet.top + 1 : false;
      lead.set(leading ? 1 : 0);
      if (sheet) startY.set(sheet.y.value);
      if (leading) {
        target.set(scroll.value);
        drive.set(1);
      }
    },
    onUpdate: (e) => {
      'worklet';
      const d = e.translationY - base.value; // > 0: o dedo desceu
      if (sheet && lead.value) {
        if (d <= 0) {
          // Subindo: a folha sobe até o topo; o que sobrar do arrasto rola a lista
          const up = -d;
          const travel = startY.value - sheet.top;
          sheet.y.set(startY.value - Math.min(up, travel));
          target.set(Math.min(maxScroll(), startScroll.value + Math.max(0, up - travel)));
        } else {
          // Descendo: a lista volta ao começo e, dali, a folha desce (passando da posição mais baixa, resiste)
          const s = startScroll.value - d;
          target.set(Math.max(0, s));
          let v = startY.value + Math.max(0, -s);
          if (v > sheet.bottom) v = sheet.bottom + (v - sheet.bottom) * 0.2;
          sheet.y.set(v);
        }
        return;
      }
      // A lista rola sozinha. No começo dela, puxar para baixo atualiza; antes disso o arrasto só rola, e o ponto
      // de partida acompanha o dedo
      if (pull.value === 0 && scroll.value > 0.5) {
        base.set(e.translationY);
        return;
      }
      setPull(Math.max(0, d));
      // Puxando, a lista fica parada no começo: o dedo voltando desfaz a flor sem rolar a lista junto
      if (!busy.value && pull.value > 0) scrollTo(listRef, 0, 0, false);
    },
    onDeactivate: (e) => {
      'worklet';
      if (pull.value > 0 && !busy.value) {
        if (pull.value >= TRIGGER) {
          busy.set(1);
          scheduleOnRN(begin);
        } else {
          pull.set(withSpring(0, SPRING));
        }
      }
      if (sheet && lead.value) {
        const movedSheet = Math.abs(startY.value - sheet.y.value) > 0.5;
        if (movedSheet) sheet.settle(e.velocityY);
        // A lista conduzida pelo arrasto segue com o embalo do dedo, como se rolasse sozinha
        if (Math.abs(target.value - startScroll.value) > 0.5) {
          target.set(
            withDecay({ velocity: -e.velocityY, deceleration: 0.998, clamp: [0, maxScroll()] }, (done) => {
              'worklet';
              if (done) drive.set(0);
            }),
          );
        } else {
          drive.set(0);
        }
      }
    },
  });

  // A flor completa ao chegar no ponto de atualizar; atualizando, fica completa e gira
  const bloom = useDerivedValue(() => (busy.value ? 1 : Math.min(1, pull.value / TRIGGER)));
  const listStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));
  const bloomStyle = useAnimatedStyle(() => {
    const p = pull.value;
    return {
      // Puxando, a própria flor se formando é a entrada; depois de atualizar, ela sobe esmaecendo
      opacity: busy.value ? interpolate(p, [6, HOLD * 0.7], [0, 1], 'clamp') : p > 0.5 ? 1 : 0,
      transform: [{ translateY: p / 2 - BLOOM / 2 }, { rotate: `${spin.value}deg` }],
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <View style={[styles.root, style]}>
        <Animated.View pointerEvents="none" style={[styles.bloom, bloomStyle]}>
          {/* Numa cor só, como o carregamento do resto do app (LogoSpinner) */}
          <LogoBloom progress={bloom} size={BLOOM} color={colors.accentInk} />
        </Animated.View>
        <Animated.View style={[styles.root, listStyle]}>
          <ScrollView
            {...props}
            ref={listRef}
            simultaneousWith={pan}
            // Com a folha abaixo do topo, quem move a lista é o arrasto (junto com a folha)
            scrollEnabled={sheet ? sheet.open : props.scrollEnabled}
            onLayout={(e: LayoutChangeEvent) => {
              viewH.set(e.nativeEvent.layout.height);
              onLayout?.(e);
            }}
            onContentSizeChange={(w: number, h: number) => {
              contentH.set(h);
              onContentSizeChange?.(w, h);
            }}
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

const styles = StyleSheet.create({
  root: { flex: 1 },
  bloom: { position: 'absolute', top: 0, alignSelf: 'center', width: BLOOM, height: BLOOM, transformOrigin: SPIN_ORIGIN },
});
