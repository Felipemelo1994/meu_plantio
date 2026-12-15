import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PressableScale } from '@/components/glass';
import { MapSheet } from '@/components/MapSheet';
import { MiniCard, SectionTitle } from '@/components/profile/ProfileView';
import { HeroArt, RoundButton } from '@/components/sheet';
import { Avatar, EmptyState, Loading } from '@/components/ui';
import { api, roleLabel, type User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, spacing } from '@/theme/tokens';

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
          <Ionicons name="location" size={15} color={brand.accentBright} />
          <Text style={styles.metaText} numberOfLines={1}>
            {isCoordinator && user?.nucleo.region
              ? `${user.nucleo.region.label} · ${user.nucleo.region.name}`
              : `Núcleo ${user?.nucleo.name ?? ''}`}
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
        <Ionicons name="search" size={18} color={colors.textMuted} />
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
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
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
                {roleLabel[p.role]} · {p.nucleo.name}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.45)" />
          </View>
        </PressableScale>
      ))}
    </View>
  );
}

const TILE = {
  borderRadius: 18,
  backgroundColor: 'rgba(255,255,255,0.06)',
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: 'rgba(255,255,255,0.12)',
} as const;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { alignItems: 'center' },
  cover: { alignSelf: 'stretch', height: 130, borderRadius: 28, overflow: 'hidden' },
  faces: { flexDirection: 'row', marginTop: -36 },
  face: { borderRadius: 34, borderWidth: 3, borderColor: '#0B1A11' },
  more: { width: 66, height: 66, marginLeft: -18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A2A20' },
  moreText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 16 },
  identity: { alignItems: 'center', gap: spacing.sm, marginTop: -spacing.sm },
  title: { color: '#fff', fontFamily: fonts.semibold, fontSize: 26, lineHeight: 34 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  metaText: { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.medium, fontSize: 13, flexShrink: 1 },
  about: { color: 'rgba(255,255,255,0.6)', fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  cards: { flexDirection: 'row', gap: spacing.sm },
  search: {
    ...TILE,
    height: 50,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, color: '#fff', fontFamily: fonts.regular, fontSize: 15, paddingVertical: 0 },
  group: { gap: spacing.sm },
  tile: { ...TILE, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  name: { color: '#fff', fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  sub: { color: 'rgba(255,255,255,0.55)', fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
});
