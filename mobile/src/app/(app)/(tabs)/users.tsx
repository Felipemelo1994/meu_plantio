import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AmbientBackground, GlassHeader, GlassInput, TAB_BAR_SPACE } from '@/components/glass';
import { Avatar, EmptyState, ListRow, Loading } from '@/components/ui';
import { api, roleLabel } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, spacing } from '@/theme/tokens';

/** Gerenciar Usuários (V1.0 "Android Small - 8"): busca por nome, cargo e núcleo. */
export default function UsersScreen() {
  const { colors } = useTheme();
  const { isCoordinator } = useAuth();
  const [q, setQ] = useState('');
  const { data, loading, refreshing, reload, error } = useFocusQuery(() => api.users(q), q);

  return (
    <AmbientBackground>
      <GlassHeader
        title="Gerenciar Usuários"
        back={false}
        right={
          isCoordinator ? (
            <Ionicons name="person-add" size={24} color={brand.green} onPress={() => router.push('/user/new')} accessibilityLabel="Adicionar usuário" />
          ) : undefined
        }
      />
      <View style={styles.search}>
        <GlassInput
          label="Pesquisar"
          placeholder="Pesquisar por nome, cargo e núcleo"
          value={q}
          onChangeText={setQ}
          trailing={<Ionicons name="search" size={20} color={colors.textMuted} style={{ marginRight: 8 }} />}
        />
      </View>
      {loading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(u) => u.id}
          contentContainerStyle={[styles.list, { paddingBottom: TAB_BAR_SPACE }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={brand.green} />}
          ListEmptyComponent={<EmptyState icon="people-outline" title={error ? 'Erro ao carregar' : 'Nenhum usuário encontrado'} message={error ?? undefined} />}
          renderItem={({ item }) => (
            <ListRow
              title={item.name}
              subtitle={`${roleLabel[item.role]} • N. ${item.nucleo.name}`}
              leading={<Avatar name={item.name} uri={item.avatarUrl} size={42} />}
              trailing={<Ionicons name="chevron-forward" size={18} color={brand.green} />}
              onPress={() => router.push({ pathname: '/user/[id]', params: { id: item.id } })}
            />
          )}
        />
      )}
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  list: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingTop: spacing.xs },
});
