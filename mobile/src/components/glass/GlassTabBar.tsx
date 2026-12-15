import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { GlassView } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  FadeInDown,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useBottomInset } from '@/lib/insets';
import { openPanel, usePanelTab, useTabBarHidden, type Panel } from '@/lib/homeEvents';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { brand, fonts, motion, radius } from '@/theme/tokens';
import { GlassLayer } from './GlassLayer';
import { NATIVE_LIQUID_GLASS } from './GlassSurface';
import { useTabBlurTarget, type BlurTargetRef } from './BlurTargets';
import { AppIcon, QR_ICON, type AppIconName } from '../AppIcon';

/** Espaço que as telas reservam no fim do scroll para não ficarem atrás da barra. */
export const TAB_BAR_SPACE = 120;

const BAR_HEIGHT = 66;
const BAR_PADDING = 8;
const SCAN = 50; // círculo do botão de adicionar planta
const LENS_INSET = 6; // folga entre a lente da aba ativa e a borda da barra
const ACTIVE = brand.accentBright;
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
 * Barra de abas no estilo Liquid Glass: pílula de vidro translúcido que desfoca o conteúdo atrás, com bordas
 * claras (reflexo especular) e uma "lente" de vidro que desliza e estica até a aba ativa.
 * Adicionar planta é um círculo verde sólido no centro da barra. No iOS 26+ usa o material nativo da Apple.
 */
export function GlassTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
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
  // O botão do centro (adicionar) já é destacado: com ele ativo, a lente some
  const activeIsScan = state.routes[activeIndex]?.name === 'add';

  // Lente da aba ativa: desliza com mola e estica um pouco no caminho, como uma gota
  const x = useSharedValue(0);
  const stretch = useSharedValue(1);
  const lensOpacity = useSharedValue(0);
  useEffect(() => {
    if (!slot) return;
    const target = BAR_PADDING + slot * activeIndex;
    if (lensOpacity.value === 0 && x.value === 0) x.value = target;
    else {
      x.value = withSpring(target, motion.spring);
      stretch.value = withSequence(withTiming(1.22, { duration: 140, easing: Easing.out(Easing.quad) }), withSpring(1, motion.springSoft));
    }
    lensOpacity.value = withTiming(activeIsScan ? 0 : 1, { duration: 200 });
  }, [slot, activeIndex, activeIsScan, x, stretch, lensOpacity]);
  const lensStyle = useAnimatedStyle(() => ({
    width: slot,
    opacity: lensOpacity.value,
    transform: [{ translateX: x.value }, { scaleX: stretch.value }],
  }));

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
          <Glass key={blurKey} radius={BAR_HEIGHT / 2} blurTarget={blurTarget} />
          <Animated.View style={[styles.lens, lensStyle]}>
            <View style={styles.lensInner}>
              <LinearGradient
                colors={['rgba(255,255,255,0.20)', 'rgba(255,255,255,0.07)', 'rgba(255,255,255,0.12)']}
                locations={[0, 0.55, 1]}
                style={StyleSheet.absoluteFill}
              />
            </View>
          </Animated.View>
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
              icon={focused ? tab.icon[1] : tab.icon[0]}
              onPress={onPress}
            />
          );
        })}
      </Animated.View>
    </Animated.View>
  );
}

/** Vidro da barra: nativo no iOS 26+, `GlassLayer` com desfoque do conteúdo da aba nas demais. */
function Glass({ radius: r, blurTarget }: { radius: number; blurTarget?: BlurTargetRef }) {
  if (NATIVE_LIQUID_GLASS) {
    return <GlassView glassEffectStyle="regular" colorScheme="dark" style={[StyleSheet.absoluteFill, { borderRadius: r }]} />;
  }
  // Desfoque forte e vidro claro: o que passa atrás da barra aparece borrado através dela
  return <GlassLayer radius={r} tone="frost" blur={45} blurTarget={blurTarget} />;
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
  const scale = useSharedValue(1);
  const active = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    // Ao ativar, o ícone dá um pequeno "salto"
    if (focused) scale.value = withSequence(withSpring(1.12, motion.press), withSpring(1, motion.spring));
    active.value = withTiming(focused ? 1 : 0, { duration: 220 });
  }, [focused, scale, active]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const labelStyle = useAnimatedStyle(() => ({ color: interpolateColor(active.value, [0, 1], ['rgba(255,255,255,0.72)', ACTIVE]) }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => scale.set(withSpring(0.86, motion.press))}
      onPressOut={() => scale.set(withSpring(1, motion.spring))}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={a11yLabel ?? label}
      style={styles.item}
    >
      <Animated.View style={iconStyle}>
        <AppIcon name={icon} size={22} color={focused ? ACTIVE : 'rgba(255,255,255,0.8)'} />
      </Animated.View>
      <Animated.Text numberOfLines={1} style={[styles.label, labelStyle]}>
        {label}
      </Animated.Text>
    </Pressable>
  );
}

/** Botão central de QR Code: círculo verde sólido, um pouco maior que os ícones, dentro da barra. */
function ScanButton({ label, focused, onPress }: { label?: string; focused: boolean; onPress: () => void }) {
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
          colors={[brand.accentBright, brand.accent, brand.accentDeep]}
          locations={[0, 0.5, 1]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <AppIcon name="add" size={30} color="#FFFFFF" />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  lens: { position: 'absolute', left: 0, top: LENS_INSET, bottom: LENS_INSET, paddingHorizontal: 2 },
  lensInner: {
    flex: 1,
    borderRadius: radius.pill,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', height: BAR_HEIGHT, gap: 3 },
  label: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  scan: {
    width: SCAN,
    height: SCAN,
    borderRadius: SCAN / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(190,255,215,0.35)',
  },
  // Ativo: anel claro em volta do círculo
  scanFocused: { borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' },
});
