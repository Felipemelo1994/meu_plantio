import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { PressableScale } from '@/components/glass';
import { MapSheet } from '@/components/MapSheet';
import { MiniCard, SectionTitle } from '@/components/profile/ProfileView';
import { HeroArt, RoundButton } from '@/components/sheet';
import { Avatar, EmptyState, Loading } from '@/components/ui';
import { api, roleLabel, type User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme, useColors, useStyles } from '@/theme/ThemeProvider';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';

const FACES = 5;

/**
 * Gerenciar usuários num painel sobre o mapa, no mesmo estilo do Perfil: capa com os rostos do grupo, total de
 * pessoas, os números por cargo, busca por nome, cargo e núcleo, e a lista separada em coordenadores e monitores.
 */
export function UsersPanel({
  top,
  fullTop,
  onClose,
  onOpen,
  onNew,
}: {
  top: number;
  fullTop: number;
  onClose: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { isCoordinator, user } = useAuth();
  const [q, setQ] = useState('');
  const { data, loading, error } = useFocusQuery(() => api.users(q), q);
  const people = data ?? [];
  const coordinators = people.filter((p) => p.role !== 'MONITOR');
  const monitors = people.filter((p) => p.role === 'MONITOR');
  const extra = people.length - FACES;

  return (
    <MapSheet
      title="Usuários"
      top={top}
      fullTop={fullTop}
      onClose={onClose}
      initialExpanded
      right={isCoordinator ? <RoundButton icon="person-add-outline" label="Adicionar usuário" onPress={onNew} /> : undefined}
    >
      {/* Capa com os rostos do grupo sobrepostos à base */}
      <View style={styles.header}>
        <View style={styles.cover}>
          <HeroArt />
        </View>
        <View style={styles.faces}>
          {people.slice(0, FACES).map((p, i) => (
            <View key={p.id} style={[styles.face, { marginLeft: i ? -18 : 0, zIndex: FACES - i }]}>
              <Avatar name={p.name} uri={p.avatarUrl} size={60} />
            </View>
          ))}
          {extra > 0 ? (
            <View style={[styles.face, styles.more]}>
              <Text style={styles.moreText}>+{extra}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.identity}>
        <Text style={styles.title}>{data ? `${people.length} ${people.length === 1 ? 'pessoa' : 'pessoas'}` : 'Usuários'}</Text>
        <View style={styles.metaItem}>
          <AppIcon name={isCoordinator && user?.nucleo?.region ? 'location' : 'nucleo'} size={15} color={colors.accentInk} />
          <Text style={styles.metaText} numberOfLines={1}>
            {isCoordinator && user?.nucleo?.region
              ? `${user.nucleo.region.label} · ${user.nucleo.region.name}`
              : user?.nucleo
                ? `Núcleo ${user.nucleo.name}`
                : 'Coordenação geral'}
          </Text>
        </View>
        <Text style={styles.about}>Monitores e coordenadores que cuidam do plantio</Text>
      </View>

      <View style={styles.cards}>
        <MiniCard label="Total" value={data ? String(people.length) : '—'} />
        <MiniCard label="Coordenadores" value={data ? String(coordinators.length) : '—'} />
        <MiniCard label="Monitores" value={data ? String(monitors.length) : '—'} />
      </View>

      {/* Busca */}
      <View style={styles.search}>
        <AppIcon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Buscar por nome, cargo ou núcleo"
          placeholderTextColor={colors.placeholder}
          selectionColor={brand.accent}
          cursorColor={brand.accent}
          autoCorrect={false}
          returnKeyType="search"
          style={styles.searchInput}
          accessibilityLabel="Buscar usuário"
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Limpar busca">
            <AppIcon name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {loading && !data ? (
        <Loading />
      ) : people.length ? (
        <>
          <Group title="Coordenadores" people={coordinators} onOpen={onOpen} />
          <Group title="Monitores" people={monitors} onOpen={onOpen} />
        </>
      ) : (
        <EmptyState icon="people-outline" title={error ? 'Erro ao carregar' : 'Nenhum usuário encontrado'} message={error ?? undefined} />
      )}
    </MapSheet>
  );
}

function Group({ title, people, onOpen }: { title: string; people: User[]; onOpen: (id: string) => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  if (!people.length) return null;
  return (
    <View style={styles.group}>
      <SectionTitle>{title}</SectionTitle>
      {people.map((p) => (
        <PressableScale
          key={p.id}
          onPress={() => onOpen(p.id)}
          scaleTo={0.98}
          accessibilityRole="button"
          accessibilityLabel={`${p.name}, ${roleLabel[p.role]}`}
        >
          <View style={styles.tile}>
            <Avatar name={p.name} uri={p.avatarUrl} size={44} />
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>
                {p.name}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {roleLabel[p.role]}
                {p.nucleo ? ` · ${p.nucleo.name}` : ''}
              </Text>
            </View>
            <AppIcon name="chevron-forward" size={18} color={colors.ink(0.45)} />
          </View>
        </PressableScale>
      ))}
    </View>
  );
}

const tile = (colors: Palette) =>
  ({
    borderRadius: 18,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  }) as const;

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  header: { alignItems: 'center' },
  cover: { alignSelf: 'stretch', height: 130, borderRadius: 28, overflow: 'hidden' },
  faces: { flexDirection: 'row', marginTop: -36 },
  face: { borderRadius: 34, borderWidth: 3, borderColor: colors.base },
  more: { width: 66, height: 66, marginLeft: -18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.base },
  moreText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
  identity: { alignItems: 'center', gap: spacing.sm, marginTop: -spacing.sm },
  title: { color: colors.text, fontFamily: fonts.semibold, fontSize: 26, lineHeight: 34 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  metaText: { color: colors.ink(0.85), fontFamily: fonts.medium, fontSize: 13, flexShrink: 1 },
  about: { color: colors.ink(0.6), fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  cards: { flexDirection: 'row', gap: spacing.sm },
  search: {
    ...tile(colors),
    height: 50,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 0 },
  group: { gap: spacing.sm },
  tile: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  name: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  sub: { color: colors.ink(0.55), fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
});
