import type { ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { AmbientBackground } from '../glass/AmbientBackground';
import { GlassSurface } from '../glass/GlassSurface';
import { TAB_BAR_SPACE } from '../glass/GlassTabBar';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';
import type { FertilizationStatus } from '@/lib/api';

/* ---------- Tela padrão (fundo ambiente + scroll) ---------- */
export function Screen({
  header,
  children,
  scroll = true,
  withTabBar = false,
  footer,
  contentStyle,
}: {
  header?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  withTabBar?: boolean;
  footer?: ReactNode;
  contentStyle?: ViewStyle;
}) {
  const bottom = withTabBar ? TAB_BAR_SPACE : footer ? 110 : spacing.xxl;
  return (
    <AmbientBackground>
      {header}
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: bottom }, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.flex, contentStyle]}>{children}</View>
      )}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </AmbientBackground>
  );
}

/* ---------- Avatar (iniciais em gradiente verde ou foto) ---------- */
export function Avatar({ name, uri, size = 48 }: { name: string; uri?: string | null; size?: number }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={shape} accessibilityLabel={name} />;
  return (
    <LinearGradient colors={[brand.greenLight, brand.greenDark]} style={[shape, styles.center]}>
      <Text style={{ color: '#fff', fontFamily: fonts.semibold, fontSize: size * 0.38 }}>{initials}</Text>
    </LinearGradient>
  );
}

/* ---------- Status de adubamento ---------- */
export const statusMeta: Record<FertilizationStatus, { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  ADUBADA: { label: 'Adubada', color: brand.sage, icon: 'leaf' },
  PROXIMA: { label: 'Próxima do adubamento', color: brand.warning, icon: 'time' },
  NAO_ADUBADA: { label: 'Não adubada', color: brand.danger, icon: 'alert-circle' },
};

export function StatusBadge({ status, compact }: { status: FertilizationStatus; compact?: boolean }) {
  const m = statusMeta[status];
  return (
    <View style={[styles.badge, { backgroundColor: m.color + '26' }]} accessibilityLabel={m.label}>
      <Ionicons name={m.icon} size={14} color={m.color} />
      {compact ? null : <Text style={[styles.badgeText, { color: m.color }]}>{m.label}</Text>}
    </View>
  );
}

/* ---------- Cartão de informações (chave → valor) ---------- */
export function InfoCard({ title, rows, right }: { title?: string; rows: [string, string | undefined | null][]; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <GlassSurface style={styles.infoCard}>
      {title ? (
        <View style={[styles.infoHeader, { borderBottomColor: colors.hairline }]}>
          <Text style={[t.heading, { color: colors.text, flex: 1 }]}>{title}</Text>
          {right}
        </View>
      ) : null}
      {rows.map(([k, v]) => (
        <View key={k} style={styles.infoRow}>
          <Text style={[t.body, { color: colors.textMuted }]}>{k}</Text>
          <Text style={[t.body, styles.infoValue, { color: colors.text }]} numberOfLines={2}>
            {v || '—'}
          </Text>
        </View>
      ))}
    </GlassSurface>
  );
}

/* ---------- Item de lista em vidro ---------- */
export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}
    >
      <GlassSurface radius={radius.md} interactive style={styles.row}>
        {leading}
        <View style={styles.flex}>
          <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[t.caption, { color: colors.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {trailing}
      </GlassSurface>
    </Pressable>
  );
}

/* ---------- Item de menu (Preferências) ---------- */
export function MenuRow({
  icon,
  title,
  description,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const color = danger ? brand.danger : brand.green;
  return (
    <ListRow
      title={title}
      subtitle={description}
      onPress={onPress}
      leading={
        <View style={[styles.menuIcon, { backgroundColor: color + '1F' }]}>
          <Ionicons name={icon} size={22} color={color} />
        </View>
      }
      trailing={<Ionicons name="chevron-forward" size={18} color={color} />}
    />
  );
}

/* ---------- Diversos ---------- */
export function SectionTitle({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <View style={[styles.line, { backgroundColor: colors.textMuted }]} />
      <Text style={[t.bodyMedium, { color: colors.text }]}>{children}</Text>
      <View style={[styles.line, { backgroundColor: colors.textMuted }]} />
    </View>
  );
}

export function Loading() {
  return (
    <View style={[styles.flex, styles.center, { padding: spacing.xxl }]}>
      <ActivityIndicator color={brand.green} size="large" />
    </View>
  );
}

export function EmptyState({ icon, title, message }: { icon: keyof typeof Ionicons.glyphMap; title: string; message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.center, { padding: spacing.xxl, gap: spacing.sm }]}>
      <Ionicons name={icon} size={44} color={brand.sage} />
      <Text style={[t.heading, { color: colors.text, textAlign: 'center' }]}>{title}</Text>
      {message ? <Text style={[t.body, { color: colors.textMuted, textAlign: 'center' }]}>{message}</Text> : null}
    </View>
  );
}

export function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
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
      >
        <GlassSurface flat radius={22} interactive style={[styles.stepBtn, { opacity: disabled ? 0.4 : 1 }]}>
          <Ionicons name={icon} size={22} color={icon === 'add' ? brand.green : colors.textMuted} />
        </GlassSurface>
      </Pressable>
    );
  };
  return (
    <View style={styles.stepper}>
      {btn(-1, 'remove')}
      <View style={[styles.stepValue, { borderBottomColor: brand.sage }]}>
        <Text style={[t.display, { fontSize: 40, lineHeight: 48, color: colors.text }]}>{value}</Text>
      </View>
      {btn(1, 'add')}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  footer: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.xxl, flexDirection: 'row', gap: spacing.md },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11 },
  infoCard: { padding: spacing.lg, gap: spacing.sm },
  infoHeader: { flexDirection: 'row', alignItems: 'center', paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 4 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  infoValue: { flexShrink: 1, textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 64 },
  rowTitle: { fontFamily: fonts.medium, fontSize: 15 },
  menuIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  section: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  line: { flex: 1, height: StyleSheet.hairlineWidth, opacity: 0.6 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.md },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 64, alignItems: 'center', borderBottomWidth: 3, paddingHorizontal: spacing.sm },
});
