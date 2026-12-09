import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { GlassInput } from '@/components/glass';
import { HeroArt, HeroTitle, RoundButton, SheetScreen } from '@/components/sheet';
import { Avatar, EmptyState, ListRow, Loading } from '@/components/ui';
import { api, roleLabel } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';

/** Gerenciar Usuários: arte no topo; busca por nome, cargo e núcleo e a lista no cartão. */
export default function UsersScreen() {
  const { colors } = useTheme();
  const { isCoordinator, user } = useAuth();
  const [q, setQ] = useState('');
  const { data, loading, refreshing, reload, error } = useFocusQuery(() => api.users(q), q);
  const people = data ?? [];

  return (
    <SheetScreen
      withTabBar
      back={false}
      heroHeight={0.36}
      title="Gerenciar Usuários"
      refreshing={refreshing}
      onRefresh={reload}
      hero={<HeroArt icon="people" />}
      right={
        isCoordinator ? (
          <RoundButton icon="person-add-outline" label="Adicionar usuário" onPress={() => router.push('/user/new')} />
        ) : undefined
      }
      heroContent={
        <View style={styles.heroRow}>
          <View style={styles.flex}>
            <HeroTitle
              eyebrow="Gerenciar"
              title="Usuários"
              subtitle={
                data ? `${people.length} ${people.length === 1 ? 'pessoa' : 'pessoas'} · Núcleo ${user?.nucleo.name ?? ''}` : undefined
              }
            />
          </View>
          {/* Rostos sobrepostos dos primeiros usuários */}
          <View style={styles.faces}>
            {people.slice(0, 4).map((p, i) => (
              <View key={p.id} style={[styles.face, { marginLeft: i ? -14 : 0, zIndex: 4 - i }]}>
                <Avatar name={p.name} uri={p.avatarUrl} size={38} />
              </View>
            ))}
          </View>
        </View>
      }
    >
      <GlassInput
        label="Pesquisar"
        placeholder="Nome, cargo ou núcleo"
        value={q}
        onChangeText={setQ}
        trailing={<Ionicons name="search" size={20} color={colors.textMuted} style={{ marginRight: 6 }} />}
      />
      {loading ? (
        <Loading />
      ) : people.length ? (
        <View>
          {people.map((item, index) => (
            <ListRow
              key={item.id}
              separator={index > 0}
              title={item.name}
              subtitle={`${roleLabel[item.role]} · ${item.nucleo.name}`}
              leading={<Avatar name={item.name} uri={item.avatarUrl} size={44} />}
              trailing={<Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
              onPress={() => router.push({ pathname: '/user/[id]', params: { id: item.id } })}
            />
          ))}
        </View>
      ) : (
        <EmptyState icon="people-outline" title={error ? 'Erro ao carregar' : 'Nenhum usuário encontrado'} message={error ?? undefined} />
      )}
    </SheetScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  faces: { flexDirection: 'row', marginBottom: 4 },
  face: { borderRadius: 22, borderWidth: 2, borderColor: '#07160D' },
});
