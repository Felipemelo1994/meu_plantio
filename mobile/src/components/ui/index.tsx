import { Children, isValidElement, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { AppIcon, type AppIconName } from '../AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AmbientBackground, type GlowLevel } from '../glass/AmbientBackground';
import { GlassLayer } from '../glass/GlassLayer';
import { GlassSurface } from '../glass/GlassSurface';
import { PressableScale } from '../glass/PressableScale';
import { TAB_BAR_SPACE } from '../glass/GlassTabBar';
import { useTheme, useColors, useStyles } from '@/theme/ThemeProvider';
import { brand, fadeIn, fonts, motion, radius, spacing, type as t, type Palette } from '@/theme/tokens';
import type { FertilizationStatus } from '@/lib/api';
import { LogoSpinner } from '@/components/LogoRefresh';
import { KEYBOARD_OFFSET } from '@/lib/insets';

/* ---------- Animação de entrada (sobe e aparece, em cascata pelo índice) ---------- */
export function Appear({ index = 0, children, style }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 12) * motion.stagger)
        .duration(480)
        .easing(Easing.out(Easing.cubic))
        .withInitialValues({ transform: [{ translateY: 18 }] })}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/* ---------- Tela padrão (fundo + scroll); cada filho entra em cascata ---------- */
export function Screen({
  header,
  children,
  scroll = true,
  withTabBar = false,
  footer,
  contentStyle,
  glow = 'soft',
}: {
  header?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  withTabBar?: boolean;
  footer?: ReactNode;
  contentStyle?: ViewStyle;
  glow?: GlowLevel;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const bottom = withTabBar ? TAB_BAR_SPACE : footer ? 120 : spacing.xxl;
  const items = Children.toArray(children).map((child, i) => (
    <Appear key={isValidElement(child) && child.key != null ? child.key : i} index={i}>
      {child}
    </Appear>
  ));
  return (
    <AmbientBackground glow={glow}>
      {header}
      {scroll ? (
        // Rola sozinha até o campo em foco, logo acima do teclado (no Android a tela não encolhe com ele)
        <KeyboardAwareScrollView
          bottomOffset={KEYBOARD_OFFSET}
          contentContainerStyle={[styles.content, { paddingBottom: bottom }, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {items}
        </KeyboardAwareScrollView>
      ) : (
        <View style={[styles.content, styles.flex, contentStyle]}>{items}</View>
      )}
      {footer ? (
        <>
          {/* Degradê verde bem escuro atrás dos botões fixos: o conteúdo "some" por baixo deles sem formar uma faixa preta */}
          <LinearGradient pointerEvents="none" {...fadeIn(colors.veil, 0.97, 0.45)} style={styles.footerFade} />
          <Appear index={items.length} style={styles.footer}>
            {footer}
          </Appear>
        </>
      ) : null}
    </AmbientBackground>
  );
}

/* ---------- Avatar (iniciais em vidro verde ou foto) ---------- */
export function Avatar({ name, uri, size = 48 }: { name: string; uri?: string | null; size?: number }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={[shape, styles.avatarRing]} accessibilityLabel={name} />;
  return (
    <View style={[shape, styles.center]}>
      <GlassLayer radius={size / 2} tone="accent" />
      <Text style={{ color: colors.onAccent, fontFamily: fonts.semibold, fontSize: size * 0.36 }}>{initials}</Text>
    </View>
  );
}

/* ---------- Ícone em círculo de vidro (como os logos das listas) ---------- */
export function IconCircle({
  icon,
  color,
  size = 44,
  tint,
}: {
  icon: AppIconName;
  color?: string;
  size?: number;
  tint?: string;
}) {
  const styles = useStyles(makeStyles);
  const { text } = useColors();
  const ink = color ?? text;
  return (
    <View style={[styles.center, { width: size, height: size, borderRadius: size / 2 }]}>
      <GlassLayer radius={size / 2} fill={tint ? [tint, tint] : undefined} />
      <AppIcon name={icon} size={size * 0.45} color={ink} />
    </View>
  );
}

/* ---------- Status de adubamento ---------- */
export const statusMeta: Record<FertilizationStatus, { label: string; color: string; icon: AppIconName }> = {
  ADUBADA: { label: 'Adubada', color: brand.greenLight, icon: 'leaf' },
  PROXIMA: { label: 'Próxima do adubamento', color: brand.warning, icon: 'time' },
  NAO_ADUBADA: { label: 'Não adubada', color: brand.danger, icon: 'alert-circle' },
};

export function StatusBadge({ status, compact }: { status: FertilizationStatus; compact?: boolean }) {
  const styles = useStyles(makeStyles);
  const colors = useColors();
  const m = statusMeta[status];
  // Nas listas: só o ícone na cor do status, sem a cápsula
  if (compact) {
    return (
      <View accessible accessibilityLabel={m.label}>
        <AppIcon name={m.icon} size={17} color={m.color} />
      </View>
    );
  }
  return (
    <View style={styles.badge} accessibilityLabel={m.label}>
      {/* Cápsula de vidro tingida com a cor do status */}
      <GlassLayer radius={12} fill={[m.color + '33', m.color + '14']} rim={m.color + '55'} />
      <AppIcon name={m.icon} size={12} color={m.color} />
      <Text style={[styles.badgeText, { color: colors.vivid(m.color) }]}>{m.label}</Text>
    </View>
  );
}

/* ---------- Cabeçalho de seção ("Plantas recentes ........ Ver todas") ---------- */
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <Text style={[t.heading, { color: colors.text }]}>{title}</Text>
      {action && onAction ? (
        <Text onPress={onAction} style={[styles.sectionAction, { color: colors.textMuted }]} suppressHighlighting>
          {action}
        </Text>
      ) : null}
    </View>
  );
}

/* ---------- Cartão de informações (chave → valor, com divisórias finas) ---------- */
export function InfoCard({ title, rows, right }: { title?: string; rows: [string, string | undefined | null][]; right?: ReactNode }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <GlassSurface style={styles.infoCard}>
      {title ? (
        <View style={styles.infoHeader}>
          <Text style={[t.heading, { color: colors.text, flex: 1 }]}>{title}</Text>
          {right}
        </View>
      ) : null}
      {rows.map(([k, v], i) => (
        <View key={k} style={[styles.infoRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
          <Text style={[t.body, { color: colors.textSecondary }]}>{k}</Text>
          <Text style={[t.body, styles.infoValue, { color: colors.text }]} numberOfLines={2}>
            {v || '—'}
          </Text>
        </View>
      ))}
    </GlassSurface>
  );
}

/* ---------- Item de lista (ícone em círculo, título, subtítulo e valor à direita) ---------- */
export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  separator = false,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  /** Linha fina no topo (para listas agrupadas). */
  separator?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const highlight = useSharedValue(0);
  const bg = useAnimatedStyle(() => ({ opacity: highlight.value }));
  const content = (
    <View style={[styles.row, separator && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rowHighlight, bg]} />
      {leading}
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: colors.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
  // Linha só informativa: sem toque nem aparência de "desabilitada"
  if (!onPress) return content;
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      onPressIn={() => highlight.set(withTiming(1, { duration: 120 }))}
      onPressOut={() => highlight.set(withTiming(0, { duration: 260 }))}
    >
      {content}
    </PressableScale>
  );
}

/* ---------- Grupo de itens dentro de um cartão ---------- */
export function ListGroup({ children }: { children: ReactNode }) {
  const styles = useStyles(makeStyles);
  return <GlassSurface style={styles.group}>{children}</GlassSurface>;
}

/* ---------- Item de menu (Preferências) ---------- */
export function MenuRow({
  icon,
  title,
  description,
  onPress,
  danger,
  separator,
}: {
  icon: AppIconName;
  title: string;
  description: string;
  onPress: () => void;
  danger?: boolean;
  separator?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <ListRow
      title={title}
      subtitle={description}
      onPress={onPress}
      separator={separator}
      leading={<IconCircle icon={icon} color={danger ? brand.danger : colors.text} tint={danger ? 'rgba(255,111,111,0.12)' : undefined} />}
      trailing={<AppIcon name="chevron-forward" size={18} color={colors.textMuted} />}
    />
  );
}

/* ---------- Botão-tile (ícone em cima, rótulo embaixo) ---------- */
export function ActionTile({ icon, label, onPress }: { icon: AppIconName; label: string; onPress: () => void }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} style={styles.flex} scaleTo={0.92} accessibilityRole="button" accessibilityLabel={label}>
      <GlassSurface radius={radius.md} style={styles.tile}>
        <AppIcon name={icon} size={22} color={colors.text} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.tileLabel, { color: colors.textSecondary }]}>
          {label}
        </Text>
      </GlassSurface>
    </PressableScale>
  );
}

/* ---------- Diversos ---------- */
export function SectionTitle({ children }: { children: string }) {
  return <SectionHeader title={children} />;
}

export function Loading() {
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.flex, styles.center, { padding: spacing.xxl }]}>
      <LogoSpinner size={44} />
    </View>
  );
}

export function EmptyState({ icon, title, message }: { icon: AppIconName; title: string; message?: string }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Appear style={[styles.center, { padding: spacing.xxl, gap: spacing.md }]}>
      <IconCircle icon={icon} size={64} color={brand.accent} />
      <Text style={[t.heading, { color: colors.text, textAlign: 'center' }]}>{title}</Text>
      {message ? <Text style={[t.body, { color: colors.textMuted, textAlign: 'center' }]}>{message}</Text> : null}
    </Appear>
  );
}

export function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const btn = (delta: number, icon: 'remove' | 'add') => {
    const disabled = delta < 0 ? value <= min : value >= max;
    return (
      <Pressable
        disabled={disabled}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onChange(value + delta);
        }}
        accessibilityLabel={delta < 0 ? 'Diminuir' : 'Aumentar'}
        style={{ opacity: disabled ? 0.35 : 1 }}
      >
        <IconCircle icon={icon} color={icon === 'add' ? brand.accent : colors.text} />
      </Pressable>
    );
  };
  return (
    <View style={styles.stepper}>
      {btn(-1, 'remove')}
      <View style={[styles.stepValue, { borderBottomColor: brand.accent }]}>
        <Text style={[t.display, { fontSize: 40, lineHeight: 48, color: colors.text }]}>{value}</Text>
      </View>
      {btn(1, 'add')}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, gap: spacing.md },
  footer: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.xxl, flexDirection: 'row', gap: spacing.md },
  footerFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 150 },
  avatarRing: { borderWidth: 1.5, borderColor: colors.ink(0.2) },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  sectionAction: { fontFamily: fonts.medium, fontSize: 12 },
  infoCard: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  infoHeader: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.md },
  infoValue: { flexShrink: 1, textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, minHeight: 68 },
  rowHighlight: { backgroundColor: colors.ink(0.05), borderRadius: radius.md },
  rowTitle: { fontFamily: fonts.medium, fontSize: 15 },
  rowSubtitle: { fontFamily: fonts.regular, fontSize: 12, marginTop: 1 },
  group: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  tile: { alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: spacing.md, minHeight: 76 },
  tileLabel: { fontFamily: fonts.medium, fontSize: 11 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.md },
  stepValue: { minWidth: 64, alignItems: 'center', borderBottomWidth: 3, paddingHorizontal: spacing.sm },
});
