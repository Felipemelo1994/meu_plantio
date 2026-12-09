import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { brand, fonts, motion, radius } from '@/theme/tokens';
import { GlassLayer } from './GlassLayer';
import { NATIVE_LIQUID_GLASS } from './GlassSurface';
import { useTabBlurTarget, type BlurTargetRef } from './BlurTargets';

/** Espaço que as telas reservam no fim do scroll para não ficarem atrás da barra. */
export const TAB_BAR_SPACE = 120;

const BAR_HEIGHT = 66;
const BAR_PADDING = 8;
const ORB = 58;
const LIFT = 18; // quanto a esfera sobe acima da barra
const LENS_INSET = 6; // folga entre a lente da aba ativa e a borda da barra
const ACTIVE = brand.accentBright;

const tabs: Record<string, { label: string; icon: [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap] }> = {
  index: { label: 'Início', icon: ['home-outline', 'home'] },
  plants: { label: 'Plantas', icon: ['leaf-outline', 'leaf'] },
  scan: { label: 'Escanear', icon: ['qr-code-outline', 'qr-code'] },
  users: { label: 'Usuários', icon: ['people-outline', 'people'] },
  settings: { label: 'Ajustes', icon: ['settings-outline', 'settings'] },
};

/**
 * Barra de abas no estilo Liquid Glass: pílula de vidro translúcido que desfoca o conteúdo atrás, com bordas
 * claras (reflexo especular) e uma "lente" de vidro que desliza e estica até a aba ativa.
 * No centro, o botão de QR Code é uma bolha de vidro tingida de verde. No iOS 26+ usa o material nativo da Apple.
 */
export function GlassTabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  // `blurKey` muda quando o alvo da aba fica pronto: remonta o vidro para o desfoque ligar
  const { target: blurTarget, key: blurKey } = useTabBlurTarget(state.routes[state.index]?.key);
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const slot = width > 0 ? (width - BAR_PADDING * 2) / count : 0;
  const activeIsScan = state.routes[state.index]?.name === 'scan';

  // Lente da aba ativa: desliza com mola e estica um pouco no caminho, como uma gota
  const x = useSharedValue(0);
  const stretch = useSharedValue(1);
  const lensOpacity = useSharedValue(0);
  useEffect(() => {
    if (!slot) return;
    const target = BAR_PADDING + slot * state.index;
    if (lensOpacity.value === 0 && x.value === 0) x.value = target;
    else {
      x.value = withSpring(target, motion.spring);
      stretch.value = withSequence(withTiming(1.22, { duration: 140, easing: Easing.out(Easing.quad) }), withSpring(1, motion.springSoft));
    }
    lensOpacity.value = withTiming(activeIsScan ? 0 : 1, { duration: 200 });
  }, [slot, state.index, activeIsScan, x, stretch, lensOpacity]);
  const lensStyle = useAnimatedStyle(() => ({
    width: slot,
    opacity: lensOpacity.value,
    transform: [{ translateX: x.value }, { scaleX: stretch.value }],
  }));

  return (
    <Animated.View
      entering={FadeInDown.duration(500).delay(150).easing(Easing.out(Easing.cubic))}
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) + 4 }]}
      pointerEvents="box-none"
    >
      {/* A linha inclui a parte da bolha acima da barra, para o toque funcionar nela toda (no Android o toque fora do pai é ignorado) */}
      <View style={styles.row}>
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
          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const tab = tabs[route.name] ?? { label: options.title ?? route.name, icon: ['ellipse-outline', 'ellipse'] };
          const onPress = () => {
            Haptics.selectionAsync().catch(() => {});
            if (!focused) navigateToTab(route.key);
          };

          if (route.name === 'scan') {
            return <ScanButton key={route.key} label={options.title} focused={focused} onPress={onPress} blurTarget={blurTarget} blurKey={blurKey} />;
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
      </View>
    </Animated.View>
  );
}

/** Vidro da barra e da bolha: nativo no iOS 26+, `GlassLayer` com desfoque do conteúdo da aba nas demais. */
function Glass({ radius: r, blurTarget, accent }: { radius: number; blurTarget?: BlurTargetRef; accent?: boolean }) {
  if (NATIVE_LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme="dark"
        tintColor={accent ? 'rgba(35,167,99,0.75)' : undefined}
        style={[StyleSheet.absoluteFill, { borderRadius: r }]}
      />
    );
  }
  return <GlassLayer radius={r} tone={accent ? 'accent' : 'smoke'} blur={12} blurTarget={blurTarget} />;
}

function TabItem({
  icon,
  label,
  a11yLabel,
  focused,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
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
        <Ionicons name={icon} size={22} color={focused ? ACTIVE : 'rgba(255,255,255,0.8)'} />
      </Animated.View>
      <Animated.Text numberOfLines={1} style={[styles.label, labelStyle]}>
        {label}
      </Animated.Text>
    </Pressable>
  );
}

/** Bolha de vidro tingida de verde, um pouco acima da barra. */
function ScanButton({
  label,
  focused,
  onPress,
  blurTarget,
  blurKey,
}: {
  label?: string;
  focused: boolean;
  onPress: () => void;
  blurTarget?: BlurTargetRef;
  blurKey?: string;
}) {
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
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.scanItem}
    >
      <Animated.View style={[styles.orb, style]}>
        <Glass key={blurKey} radius={ORB / 2} blurTarget={blurTarget} accent />
        <Ionicons name="qr-code" size={23} color="#FFFFFF" />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  row: { height: BAR_HEIGHT + LIFT, flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: BAR_PADDING },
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
  scanItem: { flex: 1, alignItems: 'center', height: '100%' },
  orb: {
    width: ORB,
    height: ORB,
    borderRadius: ORB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: brand.greenDark, shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
      default: {},
    }),
  },
});
