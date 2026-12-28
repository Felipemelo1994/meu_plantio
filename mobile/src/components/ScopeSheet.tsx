import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GlassModal, GlassModalScroll } from '@/components/glass';
import { AppIcon, NUCLEO_ICON, type AppIconName } from '@/components/AppIcon';
import { RegionShape } from '@/components/PlaceShape';
import { api, type RegionWithNucleos, type ScopeSel } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { setScope, useScope } from '@/lib/scope';
import { fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';
import { LogoSpinner } from '@/components/LogoRefresh';

const same = (a: ScopeSel | null, b: ScopeSel | null) =>
  a === b || (!!a && !!b && a.kind === b.kind && (a.kind === 'all' || a.id === (b as { id: string }).id));

/**
 * Trocar o que a tela principal mostra (Coordenadores), como o seletor do painel web: o Coordenador Geral escolhe
 * todas as regiões, uma região inteira ou um núcleo; o Regional, a própria região ou um núcleo dela.
 */
export function ScopeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { user, isGeneral } = useAuth();
  const scope = useScope(user?.id);
  const [regions, setRegions] = useState<RegionWithNucleos[] | null>(null);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    api.regions().then(
      (r) => alive && setRegions(r),
      () => alive && setRegions([]),
    );
    return () => {
      alive = false;
    };
  }, [visible]);

  if (!user) return null;
  // Sem escolha guardada, vale o próprio núcleo (ou tudo, para o Coordenador Geral sem núcleo)
  const own: ScopeSel = user.nucleoId ? { kind: 'nucleo', id: user.nucleoId } : { kind: 'all' };
  const active = scope ?? own;
  const choose = (sel: ScopeSel) => {
    setScope(user.id, same(sel, own) ? null : sel);
    onClose();
  };

  return (
    <GlassModal visible={visible} onClose={onClose} title="O que mostrar" icon={NUCLEO_ICON} iconColor={colors.accentInk} scroll={false}>
      {!regions ? (
        <LogoSpinner size={24} style={styles.loading} />
      ) : (
        <GlassModalScroll style={styles.scroll} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {isGeneral ? (
            <Row
              icon="earth"
              title="Todas as regiões"
              sub={`${regions.length} regiões · ${regions.reduce((n, r) => n + r.nucleos.length, 0)} núcleos`}
              active={same(active, { kind: 'all' })}
              onPress={() => choose({ kind: 'all' })}
            />
          ) : null}
          {regions.map((r) => (
            <View key={r.id} style={styles.group}>
              <Text style={styles.groupTitle}>
                {r.label} · {r.name}
              </Text>
              <Row
                shape={r.ufs.length || r.places?.length ? r : undefined}
                icon="earth"
                title={`Toda a ${r.label}`}
                sub={`${r.nucleos.length} ${r.nucleos.length === 1 ? 'núcleo' : 'núcleos'} · ${r.nucleos.reduce((n, x) => n + x.activePlants, 0)} plantas`}
                active={same(active, { kind: 'region', id: r.id })}
                onPress={() => choose({ kind: 'region', id: r.id })}
              />
              {r.nucleos.map((n) => (
                <Row
                  key={n.id}
                  icon={NUCLEO_ICON}
                  title={n.name}
                  sub={`${n.activePlants} ${n.activePlants === 1 ? 'planta' : 'plantas'}${n.id === user.nucleoId ? ' · seu núcleo' : ''}`}
                  active={same(active, { kind: 'nucleo', id: n.id })}
                  onPress={() => choose({ kind: 'nucleo', id: n.id })}
                />
              ))}
            </View>
          ))}
        </GlassModalScroll>
      )}
    </GlassModal>
  );
}

function Row({
  icon,
  shape,
  title,
  sub,
  active,
  onPress,
}: {
  icon?: AppIconName;
  /** Estados (no Brasil) ou países e continentes (fora dele) da região. */
  shape?: { ufs: string[]; places?: string[] };
  title: string;
  sub: string;
  active: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, active && styles.rowActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${title}, ${sub}`}
    >
      <View style={styles.rowIcon}>
        {shape ? <RegionShape region={shape} size={28} /> : <AppIcon name={icon ?? NUCLEO_ICON} size={20} color={colors.accentInk} />}
      </View>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, active && { color: colors.accentInk }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {active ? <AppIcon name="checkmark-circle" size={22} color={colors.accentInk} /> : null}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  loading: { marginVertical: spacing.xl },
  scroll: { maxHeight: 460 },
  list: { gap: spacing.md, paddingBottom: spacing.xs },
  group: { gap: spacing.sm },
  groupTitle: {
    color: colors.ink(0.5),
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 18,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  },
  rowActive: { backgroundColor: 'rgba(35,167,99,0.18)', borderColor: 'rgba(75,227,143,0.45)' },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,167,99,0.16)',
  },
  flex: { flex: 1 },
  rowTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  rowSub: { color: colors.ink(0.55), fontFamily: fonts.regular, fontSize: 12 },
});
