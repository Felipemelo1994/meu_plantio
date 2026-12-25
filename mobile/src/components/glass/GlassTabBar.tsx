import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useBottomInset } from '@/lib/insets';
import { openPanel, usePanelTab, useTabBarHidden, type Panel } from '@/lib/homeEvents';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { brand, fonts, motion, radius, type Palette } from '@/theme/tokens';
import { FrostGlass } from './FrostGlass';
import { useTabBlurTarget } from './BlurTargets';
import { AppIcon, QR_ICON, type AppIconName } from '../AppIcon';
import { useColors, useStyles } from '@/theme/ThemeProvider';

/** Espaço que as telas reservam no fim do scroll para não ficarem atrás da barra. */
export const TAB_BAR_SPACE = 120;

const BAR_HEIGHT = 66;
const BAR_PADDING = 8;
const SCAN = 46; // círculo do botão de adicionar planta
const DOT = 5; // ponto embaixo do nome da aba ativa
const LABEL_Y = -5; // o nome fica um pouco acima do centro, com o ponto logo abaixo
const DOT_Y = 12;
/** Mola do nome que entra: sobe, passa um pouco do lugar e assenta. */
const LABEL_IN = { damping: 13, stiffness: 240, mass: 0.7 };
const OUT = { duration: 200, easing: Easing.out(Easing.cubic) };
/** Ícones das abas paradas e o nome da ativa. */
const tabInk = (colors: Palette) => ({ dot: colors.accentInk, icon: colors.ink(0.62), label: colors.text });
/** Abas que não têm tela própria: abrem o painel delas por cima do mapa, no Início. */
const PANEL_TABS: Record<string, Panel> = {
  add: { kind: 'add' },
  scan: { kind: 'scan' },
  users: { kind: 'users' },
  settings: { kind: 'settings' },
};

const tabs: Record<string, { label: string; icon: [AppIconName, AppIconName] }> = {
  index: { label: 'Início', icon: ['home-outline', 'home'] },
  scan: { label: 'Escanear', icon: [QR_ICON, QR_ICON] },
  users: { label: 'Usuários', icon: ['people-outline', 'people'] },
  settings: { label: 'Ajustes', icon: ['settings-outline', 'settings'] },
};

/**
 * Barra de abas: pílula de vidro fosco translúcido (transparência e desfoque, como os modais do painel web). As abas paradas mostram só o ícone; na
 * ativa, o ícone sobe e some e o nome entra no lugar, com um ponto verde embaixo. O ponto viaja de uma aba para a
 * outra esticando como uma gota (a frente corre na frente e a traseira alcança depois).
 * Adicionar planta é um círculo verde sóbrio no centro da barra. No iOS 26+ usa o material nativo da Apple.
 */
export function GlassTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const styles = useStyles(makeStyles);
  // Sem o teclado: com ele aberto a barra fica embaixo dele, em vez de subir junto
  const bottomInset = useBottomInset();
  // `blurKey` muda quando o alvo da aba fica pronto: remonta o vidro para o desfoque ligar
  const { target: blurTarget, key: blurKey } = useTabBlurTarget(state.routes[state.index]?.key);
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  // Aba acesa: a do painel aberto no Início (Escanear, Usuários, Ajustes) ou a da tela atual
  const panelTab = usePanelTab();
  const panelIndex = panelTab ? state.routes.findIndex((r) => r.name === panelTab) : -1;
  const activeIndex = panelIndex >= 0 ? panelIndex : state.index;
  const slot = width > 0 ? (width - BAR_PADDING * 2) / count : 0;
  // O botão do centro (adicionar) já é destacado: com ele ativo, o ponto some
  const activeIsScan = state.routes[activeIndex]?.name === 'add';

  // Ponto da aba ativa, pelas bordas esquerda e direita: a borda do lado para onde ele vai corre na frente e a
  // outra vai atrás, então no caminho ele vira um traço que liga as duas abas e depois volta a ser um ponto.
  const dotLeft = useSharedValue(-1);
  const dotRight = useSharedValue(-1);
  const dotOpacity = useSharedValue(0);
  useEffect(() => {
    if (!slot) return;
    const center = BAR_PADDING + slot * (activeIndex + 0.5);
    const l = center - DOT / 2;
    const r = center + DOT / 2;
    if (dotLeft.get() < 0) {
      dotLeft.set(l);
      dotRight.set(r);
    } else if (l !== dotLeft.get()) {
      const lead = { duration: 230, easing: Easing.out(Easing.cubic) };
      const trail = { duration: 260, easing: Easing.inOut(Easing.cubic) };
      if (l > dotLeft.get()) {
        dotRight.set(withTiming(r, lead));
        dotLeft.set(withDelay(90, withTiming(l, trail)));
      } else {
        dotLeft.set(withTiming(l, lead));
        dotRight.set(withDelay(90, withTiming(r, trail)));
      }
    }
    dotOpacity.set(withTiming(activeIsScan ? 0 : 1, { duration: 180 }));
  }, [slot, activeIndex, activeIsScan, dotLeft, dotRight, dotOpacity]);
  const dotStyle = useAnimatedStyle(() => ({
    opacity: dotOpacity.get(),
    left: dotLeft.get(),
    width: Math.max(DOT, dotRight.get() - dotLeft.get()),
  }));
  const ink = tabInk(useColors());

  // Escondida (ex.: formulário de nova planta aberto): desce e some, como na entrada da barra; volta do mesmo jeito
  const hidden = useTabBarHidden();
  const hide = useSharedValue(0);
  useEffect(() => {
    hide.set(withTiming(hidden ? 1 : 0, { duration: hidden ? 320 : 500, easing: Easing.out(Easing.cubic) }));
  }, [hidden, hide]);
  const hideStyle = useAnimatedStyle(() => ({
    opacity: 1 - hide.value,
    transform: [{ translateY: hide.value * (BAR_HEIGHT + 40) }],
  }));

  return (
    <Animated.View
      entering={FadeInDown.duration(500).delay(150).easing(Easing.out(Easing.cubic))}
      style={[styles.wrap, { bottom: Math.max(bottomInset, 10) + 4 }]}
      pointerEvents="box-none"
    >
      <Animated.View style={[styles.row, hideStyle]} pointerEvents={hidden ? 'none' : 'box-none'}>
        <View pointerEvents="none" style={styles.bar} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {/* Vidro fosco translúcido (o mesmo dos modais e dos botões sobre o mapa): a tela da aba aparece desfocada */}
          <FrostGlass radius={BAR_HEIGHT / 2} target={blurTarget ? { target: blurTarget, key: blurKey ?? '' } : null} />
          <Animated.View style={[styles.dot, { backgroundColor: ink.dot }, dotStyle]} />
        </View>

        {state.routes.map((route, index) => {
          const focused = activeIndex === index;
          const { options } = descriptors[route.key];
          const tab = tabs[route.name] ?? { label: options.title ?? route.name, icon: ['ellipse-outline', 'ellipse'] };
          const onPress = () => {
            Haptics.selectionAsync().catch(() => {});
            const panel = PANEL_TABS[route.name];
            if (panel) {
              // Abre o painel no Início (vai para o Início se estiver noutra aba); o painel já aberto fica como está
              const home = state.routes.find((r) => r.name === 'index');
              if (home && state.routes[state.index]?.key !== home.key) navigateToTab(home.key);
              if (!focused) openPanel(panel);
            } else {
              // Avisa a tela (ex.: tocar em Início já estando nele volta a mostrar o mapa todo)
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (state.index !== index && !event.defaultPrevented) navigateToTab(route.key);
            }
          };

          // Adicionar planta: o círculo verde no centro da barra
          if (route.name === 'add') {
            return <ScanButton key={route.key} label={options.title} focused={focused} onPress={onPress} />;
          }
          return (
            <TabItem
              key={route.key}
              label={tab.label}
              a11yLabel={options.title}
              focused={focused}
              icon={tab.icon[0]}
              onPress={onPress}
            />
          );
        })}
      </Animated.View>
    </Animated.View>
  );
}

function TabItem({
  icon,
  label,
  a11yLabel,
  focused,
  onPress,
}: {
  icon: AppIconName;
  label: string;
  a11yLabel?: string;
  focused: boolean;
  onPress: () => void;
}) {
  const styles = useStyles(makeStyles);
  const ink = tabInk(useColors());
  const scale = useSharedValue(1);
  // 0 = parada (só o ícone), 1 = ativa (só o nome). Entra com mola (o nome passa um pouco e assenta); sai suave.
  const p = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    p.set(focused ? withSpring(1, LABEL_IN) : withTiming(0, OUT));
  }, [focused, p]);
  // Ícone: sobe e some ao ativar; ao desativar, desce de cima de volta ao lugar
  const iconStyle = useAnimatedStyle(() => {
    const v = p.get();
    return {
      opacity: interpolate(v, [0, 0.55], [1, 0], 'clamp'),
      transform: [{ translateY: -18 * v }, { scale: scale.get() * interpolate(v, [0, 1], [1, 0.85], 'clamp') }],
    };
  });
  // Nome: vem de baixo e aparece; ao sair, desce e some
  const labelStyle = useAnimatedStyle(() => {
    const v = p.get();
    return {
      opacity: interpolate(v, [0.25, 0.9], [0, 1], 'clamp'),
      transform: [{ translateY: LABEL_Y + 12 * (1 - v) }, { scale: scale.get() }],
    };
  });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => scale.set(withSpring(0.88, motion.press))}
      onPressOut={() => scale.set(withSpring(1, motion.spring))}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={a11yLabel ?? label}
      style={styles.item}
    >
      <Animated.View style={[styles.layer, iconStyle]}>
        <AppIcon name={icon} size={23} color={ink.icon} />
      </Animated.View>
      <Animated.View style={[styles.layer, labelStyle]}>
        <Text numberOfLines={1} style={[styles.label, { color: ink.label }]}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** Botão central de adicionar planta: círculo verde sóbrio, um pouco maior que os ícones, dentro da barra. */
function ScanButton({ label, focused, onPress }: { label?: string; focused: boolean; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const scale = useSharedValue(1);
  useEffect(() => {
    if (focused) scale.value = withSequence(withSpring(1.08, motion.press), withSpring(1, motion.spring));
  }, [focused, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => scale.set(withSpring(0.9, motion.press))}
      onPressOut={() => scale.set(withSpring(1, motion.spring))}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label ?? 'Adicionar planta'}
      style={styles.item}
    >
      <Animated.View style={[styles.scan, focused && styles.scanFocused, style]}>
        <LinearGradient
          colors={[brand.accent, brand.accentDeep]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <AppIcon name="add" size={26} color={colors.onAccent} />
      </Animated.View>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  row: { height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: BAR_PADDING },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: BAR_HEIGHT,
    borderRadius: radius.pill,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
      default: {},
    }),
  },
  dot: { position: 'absolute', top: BAR_HEIGHT / 2 + DOT_Y - DOT / 2, height: DOT, borderRadius: DOT / 2 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', height: BAR_HEIGHT },
  // Ícone e nome ocupam o mesmo lugar e se revezam
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 16, letterSpacing: 0.1 },
  scan: {
    width: SCAN,
    height: SCAN,
    borderRadius: SCAN / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(190,255,215,0.22)',
  },
  // Ativo: anel verde em volta do círculo
  scanFocused: { borderWidth: 2, borderColor: colors.accentInk },
});
