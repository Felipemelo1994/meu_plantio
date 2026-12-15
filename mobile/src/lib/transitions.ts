import { Animated, Easing } from 'react-native';
import type { StackCardStyleInterpolator, StackNavigationOptions } from 'expo-router/js-stack';

type TransitionSpec = NonNullable<StackNavigationOptions['transitionSpec']>['open'];

/** Curva das transições do app: começa rápida e assenta devagar, sem "tranco" no fim. */
export const SCREEN_EASING = Easing.bezier(0.22, 1, 0.36, 1);

/** Progresso parado em 0 (tela sem nenhuma outra por cima), no mesmo tipo do `progress` da pilha. */
const ZERO = new Animated.Value(0).interpolate<number>({ inputRange: [0, 1], outputRange: [0, 1] });

const clamp = { extrapolate: 'clamp' } as const;

/**
 * Ida e volta em fade + deslize: a tela nova entra da direita aparecendo, a de trás recua um pouco para a
 * esquerda e some. Usada no login, onde o fundo é um só atrás das telas transparentes.
 */
export const slideFade: StackCardStyleInterpolator = ({ current, next, layouts }) => {
  const width = layouts.screen.width;
  const leave = next ? next.progress : ZERO;
  return {
    cardStyle: {
      opacity: Animated.multiply(
        current.progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1], ...clamp }),
        leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0], ...clamp }),
      ),
      transform: [
        {
          translateX: Animated.add(
            current.progress.interpolate({ inputRange: [0, 1], outputRange: [width * 0.35, 0], ...clamp }),
            leave.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.2], ...clamp }),
          ),
        },
      ],
    },
  };
};

/**
 * Telas opacas (as do app): a nova desliza da direita por cima da de trás, aparecendo nos primeiros
 * instantes; a de trás recua devagar (parallax) e escurece de leve. Nada fica transparente por muito
 * tempo, então não há "buraco" escuro no meio da troca.
 */
export const slideOver: StackCardStyleInterpolator = ({ current, next, layouts }) => {
  const width = layouts.screen.width;
  const leave = next ? next.progress : ZERO;
  return {
    cardStyle: {
      opacity: current.progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1], ...clamp }),
      transform: [
        {
          translateX: Animated.add(
            current.progress.interpolate({ inputRange: [0, 1], outputRange: [width * 0.6, 0], ...clamp }),
            leave.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.18], ...clamp }),
          ),
        },
      ],
    },
    overlayStyle: { opacity: leave.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35], ...clamp }) },
  };
};

/** Telas de criação: sobem um pouco de baixo aparecendo; a de trás fica parada e escurece de leve. */
export const riseFade: StackCardStyleInterpolator = ({ current, next, layouts }) => {
  const leave = next ? next.progress : ZERO;
  return {
    cardStyle: {
      opacity: current.progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1], ...clamp }),
      transform: [
        { translateY: current.progress.interpolate({ inputRange: [0, 1], outputRange: [layouts.screen.height * 0.12, 0], ...clamp }) },
        { scale: leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96], ...clamp }) },
      ],
    },
  };
};

const open: TransitionSpec = { animation: 'timing', config: { duration: 420, easing: SCREEN_EASING } };
const close: TransitionSpec = { animation: 'timing', config: { duration: 340, easing: SCREEN_EASING } };

const base: StackNavigationOptions = {
  headerShown: false,
  cardOverlayEnabled: false,
  cardShadowEnabled: false,
  gestureEnabled: true,
  transitionSpec: { open, close },
};

export const authStackOptions: StackNavigationOptions = {
  ...base,
  cardStyle: { backgroundColor: 'transparent' },
  gestureDirection: 'horizontal',
  cardStyleInterpolator: slideFade,
};

export const pushOptions: StackNavigationOptions = {
  ...base,
  cardStyle: { backgroundColor: '#050A07' },
  // Escurece a tela de trás enquanto a nova passa por cima
  cardOverlayEnabled: true,
  gestureDirection: 'horizontal',
  cardStyleInterpolator: slideOver,
};

export const riseOptions: StackNavigationOptions = {
  ...base,
  cardStyle: { backgroundColor: '#050A07' },
  gestureDirection: 'vertical',
  cardStyleInterpolator: riseFade,
};
