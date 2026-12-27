import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { KeyboardAwareScrollView, KeyboardController } from 'react-native-keyboard-controller';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NoBackgroundBlur } from '@/components/glass/BlurTargets';
import { FrostGlass } from '@/components/glass/FrostGlass';
import { TAB_BAR_SPACE } from '@/components/glass/GlassTabBar';
import { RoundButton, SHEET_RADIUS } from '@/components/sheet';
import { KEYBOARD_OFFSET } from '@/lib/insets';
import { fadeOut, fonts, spacing, type Palette } from '@/theme/tokens';
import { useStyles, useColors } from '@/theme/ThemeProvider';

/** Duração da subida do painel: o conteúdo só é montado depois dela. */
const ENTER_MS = 400;
/** Entrada e saída do painel: desliza de baixo e desacelera, sem quicar. */
const ENTER = SlideInDown.duration(ENTER_MS).easing(Easing.out(Easing.cubic));
const EXIT = SlideOutDown.duration(260).easing(Easing.in(Easing.cubic));
const SPRING = { damping: 26, stiffness: 240, overshootClamping: true };
/** O véu atrás do painel aparece e some no mesmo ritmo da subida e da descida dele. */
const DIM_ENTER = FadeIn.duration(ENTER_MS).easing(Easing.out(Easing.cubic));
const DIM_EXIT = FadeOut.duration(260).easing(Easing.in(Easing.cubic));
/** Opacidade do véu com o painel todo aberto. */
const DIM_MAX = 0.6;

/**
 * Painel da tela principal que sobe de baixo por cima do mapa, no lugar de abrir outra tela (detalhes da planta,
 * adicionar planta). A barra do topo troca para voltar, o título e as ações (`right`). Arrastando a parte de cima,
 * o painel sobe até cobrir o mapa (logo abaixo da barra) ou volta à altura inicial; arrastado para baixo dela,
 * fecha. Com o teclado aberto, sobe sozinho até em cima, para o campo ficar à vista.
 */
export function MapSheet({
  title,
  right,
  top,
  fullTop,
  onClose,
  children,
  overlay,
  initialExpanded = false,
}: {
  title: string;
  right?: ReactNode;
  /** Altura (a partir do alto da tela) onde o painel começa. */
  top: number;
  /** Até onde o painel sobe ao ser arrastado para cima (cobrindo o mapa). */
  fullTop: number;
  onClose: () => void;
  /** Conteúdo rolável do painel. */
  children: ReactNode;
  /** Modais e o que mais ficar por cima de tudo. */
  overlay?: ReactNode;
  /** Abre já lá em cima, cobrindo a tela toda (ex.: formulário de nova planta). */
  initialExpanded?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();

  // O painel tem a altura da tela inteira (a partir de fullTop) e fica deslocado para baixo: offset = posição inicial
  const rest = top - fullTop;
  const [expanded, setExpanded] = useState(initialExpanded);
  // O conteúdo (ex.: o formulário, com vários campos de vidro desfocado) é pesado de montar: se entrasse junto, a
  // subida do painel engasgaria. O painel sobe vazio e leve, e o conteúdo aparece logo depois, esmaecendo.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), ENTER_MS);
    return () => clearTimeout(t);
  }, []);
  const drag = useSharedValue(initialExpanded ? 0 : rest);
  const start = useSharedValue(initialExpanded ? 0 : rest);
  const kbClosed = useSharedValue(false); // o teclado já foi fechado neste arrasto
  const hideKeyboard = () => Keyboard.dismiss();

  const moveTo = (open: boolean) => {
    if (!open) Keyboard.dismiss();
    drag.set(withSpring(open ? 0 : rest, SPRING));
    setExpanded(open);
  };

  // Teclado abriu (campo do formulário): sobe até em cima
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      drag.set(withSpring(0, SPRING));
      setExpanded(true);
    });
    return () => sub.remove();
  }, [drag]);

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-20, 20],
    onActivate: () => {
      'worklet';
      start.set(drag.value);
      kbClosed.set(false);
    },
    onUpdate: (e) => {
      'worklet';
      // Baixando o painel, de qualquer altura: fecha o teclado na hora, sem esperar soltar
      if (e.translationY > 0 && !kbClosed.value) {
        kbClosed.set(true);
        scheduleOnRN(hideKeyboard);
      }
      const v = start.value + e.translationY;
      // Acima do topo resiste (como um elástico)
      drag.set(v < 0 ? v * 0.2 : v);
    },
    onDeactivate: (e) => {
      'worklet';
      // Passou bem da altura inicial para baixo (ou jogou para baixo de lá): fecha
      if (drag.value > rest + 110 || (e.velocityY > 900 && drag.value > rest - 40)) {
        scheduleOnRN(onClose);
        return;
      }
      // Senão, vai para a posição mais próxima de onde o embalo levaria: aberto (cobrindo o mapa) ou inicial
      const projected = drag.value + e.velocityY * 0.18;
      const open = Math.abs(projected) < Math.abs(projected - rest);
      drag.set(withSpring(open ? 0 : rest, { ...SPRING, velocity: e.velocityY }));
      scheduleOnRN(setExpanded, open);
    },
  });
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  // Véu sobre tudo o que fica atrás do painel: acompanha o painel pelo caminho todo, de transparente (na altura do
  // meio, com o mapa à mostra) a meio escuro (lá em cima), sem saltos. Não fecha por completo: o painel é de vidro,
  // e o mapa continua aparecendo de leve em volta dele, como através dele
  const dimStyle = useAnimatedStyle(() => ({ opacity: interpolate(drag.value, [rest, 0], [0, DIM_MAX], 'clamp') }));

  return (
    <>
      {/* Véu (entra e sai junto com o painel) */}
      <Animated.View entering={DIM_ENTER} exiting={DIM_EXIT} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
      </Animated.View>

      {/* Barra do topo do painel */}
      <Animated.View
        entering={FadeIn.duration(250)}
        exiting={FadeOut.duration(200)}
        pointerEvents="box-none"
        style={[styles.bar, { paddingTop: insets.top + spacing.sm }]}
      >
        <LinearGradient pointerEvents="none" {...fadeOut(colors.veil, 0.85)} style={StyleSheet.absoluteFill} />
        <RoundButton
          icon="chevron-back"
          label="Voltar"
          onPress={() => {
            // Fecha o teclado antes: no Android, se o campo em foco some (ex.: sair da edição), ele ficava aberto
            KeyboardController.dismiss();
            onClose();
          }}
        />
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {/* Mesma largura dos dois lados, para o título ficar no centro */}
        <View style={styles.barRight}>{right ?? <View style={styles.barSpacer} />}</View>
      </Animated.View>

      {/* Painel. O contêiner vai do topo até a base, mas só o painel (deslocado) recebe toques: com ele arrastado
          para baixo, o mapa que aparece acima continua navegável e as plantas nele podem ser tocadas */}
      <Animated.View entering={ENTER} exiting={EXIT} pointerEvents="box-none" style={[styles.sheet, { top: fullTop }]}>
        <Animated.View style={[styles.flex, dragStyle]}>
          {/* Vidro fosco: o mapa aparece desfocado através da folha (os cantos de baixo ficam fora da tela) */}
          <View pointerEvents="none" style={styles.sheetGlass}>
            <FrostGlass radius={SHEET_RADIUS} />
          </View>
          <GestureDetector gesture={pan}>
            <Pressable
              onPress={() => moveTo(!expanded)}
              style={styles.handle}
              accessibilityRole="button"
              accessibilityLabel={expanded ? 'Mostrar o mapa' : 'Expandir o painel'}
            >
              <View style={styles.grabber} />
            </Pressable>
          </GestureDetector>
          {/* Com o teclado aberto, rola sozinha até o campo em foco e abre espaço embaixo para ele */}
          <KeyboardAwareScrollView
            bottomOffset={KEYBOARD_OFFSET}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              // Embaixo: espaço da barra de abas e da parte do painel fora da tela
              { paddingBottom: TAB_BAR_SPACE + spacing.lg + (expanded ? 0 : rest) },
            ]}
          >
            {ready ? (
              <Animated.View entering={FadeIn.duration(220)} style={styles.content}>
                {/* Painel opaco: o desfoque real dos campos não apareceria e redesenharia o fundo a cada quadro */}
                <NoBackgroundBlur>{children}</NoBackgroundBlur>
              </Animated.View>
            ) : null}
          </KeyboardAwareScrollView>
        </Animated.View>
      </Animated.View>

      {overlay}
    </>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  dim: { backgroundColor: colors.sheet[3] },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  title: { flex: 1, textAlign: 'center', color: colors.text, fontFamily: fonts.semibold, fontSize: 17 },
  barRight: { flexDirection: 'row', gap: spacing.sm },
  barSpacer: { width: 46 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: 'hidden',
  },
  sheetGlass: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -SHEET_RADIUS },
  handle: { alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.md },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.ink(0.28) },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg },
});
