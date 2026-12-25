import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from './AppIcon';
import { MoonIcon, SunIcon } from './ThemeIcons';
import { useStyles, useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, palette, spacing, type ColorScheme, type Palette } from '@/theme/tokens';

const OPTIONS: { scheme: ColorScheme; label: string; Icon: typeof SunIcon }[] = [
  { scheme: 'dark', label: 'Escuro', Icon: MoonIcon },
  { scheme: 'light', label: 'Claro', Icon: SunIcon },
];

/**
 * Seletor do tema do app: dois cartões com uma miniatura de cada tema. O tema novo se espalha num círculo a partir
 * do ponto tocado (a mesma animação do painel web).
 */
export function ThemePicker() {
  const { scheme, setScheme } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Tema do app">
      {OPTIONS.map((o) => {
        const active = o.scheme === scheme;
        return (
          <Pressable
            key={o.scheme}
            style={[styles.card, active && styles.cardActive]}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={`Tema ${o.label.toLowerCase()}`}
            onPress={(e) => {
              if (active) return;
              void Haptics.selectionAsync();
              setScheme(o.scheme, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
            }}
          >
            <Preview colors={palette[o.scheme]} />
            <View style={styles.label}>
              <o.Icon size={18} color={active ? styles.on.color : styles.off.color} />
              <Text style={[styles.text, active ? styles.on : styles.off]}>{o.label}</Text>
              {active ? <AppIcon name="checkmark-circle" size={16} color={styles.on.color} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Miniatura do tema: fundo, um cartão com duas linhas de texto e a pílula verde, nas cores do próprio tema. */
function Preview({ colors }: { colors: Palette }) {
  return (
    <View style={[fixed.preview, { backgroundColor: colors.background, borderColor: colors.ink(0.12) }]}>
      <LinearGradient colors={colors.glow} locations={[0, 0.45, 1]} style={fixed.glow} />
      <View style={[fixed.mini, { backgroundColor: colors.ink(0.08), borderColor: colors.ink(0.12) }]}>
        <View style={[fixed.line, { width: '70%', backgroundColor: colors.ink(0.85) }]} />
        <View style={[fixed.line, { width: '45%', backgroundColor: colors.ink(0.4) }]} />
      </View>
      <View style={fixed.pill} />
    </View>
  );
}

const fixed = StyleSheet.create({
  preview: { height: 74, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', padding: 10, gap: 8 },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 46, opacity: 0.8 },
  mini: { borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, padding: 7, gap: 5 },
  line: { height: 4, borderRadius: 2 },
  pill: { alignSelf: 'flex-end', width: 34, height: 10, borderRadius: 5, backgroundColor: brand.accent },
});

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: spacing.sm },
    card: {
      flex: 1,
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: 18,
      backgroundColor: colors.pane,
      borderWidth: 1,
      borderColor: colors.paneRim,
    },
    cardActive: { borderColor: colors.accentInk, backgroundColor: 'rgba(35,167,99,0.14)' },
    label: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
    text: { flex: 1, fontFamily: fonts.semibold, fontSize: 14 },
    on: { color: colors.accentInk },
    off: { color: colors.ink(0.75) },
  });
