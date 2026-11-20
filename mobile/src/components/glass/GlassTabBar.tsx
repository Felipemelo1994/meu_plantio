import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { GlassSurface } from './GlassSurface';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, radius } from '@/theme/tokens';

/** Espaço que as telas reservam no fim do scroll para não ficarem atrás da barra. */
export const TAB_BAR_SPACE = 130;

const icons: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  index: ['home-outline', 'home'],
  plants: ['leaf-outline', 'leaf'],
  scan: ['qr-code-outline', 'qr-code'],
  users: ['people-outline', 'people'],
  settings: ['settings-outline', 'settings'],
};

/** Barra de abas flutuante em vidro, com o botão de QR Code em destaque no centro (como no Figma). */
export function GlassTabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
      <GlassSurface strong radius={radius.xl} style={styles.bar}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const [outline, filled] = icons[route.name] ?? ['ellipse-outline', 'ellipse'];
          const onPress = () => {
            Haptics.selectionAsync().catch(() => {});
            if (!focused) navigateToTab(route.key);
          };

          if (route.name === 'scan') {
            return (
              <Pressable key={route.key} onPress={onPress} accessibilityRole="button" accessibilityLabel={options.title} style={styles.centerSlot}>
                <View style={styles.fabRing}>
                  <LinearGradient colors={[brand.greenLight, brand.greenDark]} style={styles.fab}>
                    <LinearGradient colors={['rgba(255,255,255,0.5)', 'rgba(255,255,255,0)']} end={{ x: 0.5, y: 0.6 }} style={StyleSheet.absoluteFill} />
                    <Ionicons name="qr-code-outline" size={30} color="#fff" />
                  </LinearGradient>
                </View>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.title}
              style={styles.item}
            >
              <Ionicons name={focused ? filled : outline} size={24} color={focused ? brand.green : colors.textMuted} />
              <View style={[styles.dot, { backgroundColor: focused ? brand.green : 'transparent' }]} />
            </Pressable>
          );
        })}
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, bottom: 0 },
  bar: { height: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 8 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%', gap: 4 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  centerSlot: { flex: 1, alignItems: 'center' },
  fabRing: {
    marginTop: -34,
    padding: 5,
    borderRadius: 45,
    backgroundColor: 'rgba(255,255,255,0.7)',
    shadowColor: brand.greenDark,
    shadowOpacity: 0.35,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  fab: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
