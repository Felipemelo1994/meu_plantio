import { useState } from 'react';
import { FlatList, Image, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AppIcon } from '@/components/AppIcon';
import { AmbientBackground, GlassButton, GlassHeader, GlassInput, TAB_BAR_SPACE } from '@/components/glass';
import { EmptyState, ListRow, Loading, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme, useStyles } from '@/theme/ThemeProvider';
import { brand, spacing, type Palette } from '@/theme/tokens';

/** Gerenciar Plantio (V2.0 "Android Small - 2"): lista com foto, nome, status e data. */
export default function PlantsScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const { data, loading, refreshing, reload, error } = useFocusQuery(() => api.plants(q), q);

  return (
    <AmbientBackground>
      <GlassHeader
        title="Gerenciar Plantio"
        back={false}
        right={<AppIcon name="add-circle" size={30} color={brand.green} onPress={() => router.push('/plant/new')} accessibilityLabel="Adicionar planta" />}
      />
      <View style={styles.search}>
        <GlassInput
          label="Pesquisar"
          placeholder="Pesquisar pelo nome da planta"
          value={q}
          onChangeText={setQ}
          returnKeyType="search"
          trailing={<AppIcon name="search" size={20} color={colors.textMuted} style={{ marginRight: 8 }} />}
        />
      </View>
      {loading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={[styles.list, { paddingBottom: TAB_BAR_SPACE }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={brand.green} />}
          ListEmptyComponent={
            <View style={{ gap: spacing.lg }}>
              <EmptyState
                icon="leaf-outline"
                title={error ? 'Erro ao carregar' : q ? 'Nenhuma planta encontrada' : 'Nenhuma planta ainda'}
                message={error ?? 'Cadastre a primeira planta do seu plantio.'}
              />
              {!q ? <GlassButton title="Adicionar planta" onPress={() => router.push('/plant/new')} /> : null}
            </View>
          }
          renderItem={({ item }) => (
            <ListRow
              title={item.species}
              subtitle={item.planterName}
              onPress={() => router.push({ pathname: '/plant/[id]', params: { id: item.id } })}
              leading={
                item.photoUrl ? (
                  <Image source={{ uri: item.photoUrl }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]}>
                    <AppIcon name="leaf" size={20} color={brand.green} />
                  </View>
                )
              }
              trailing={
                <View style={styles.trailing}>
                  <StatusBadge status={item.fertilizationStatus} compact />
                  <Text style={[styles.date, { color: colors.textMuted }]}>{formatDate(item.plantedAt)}</Text>
                </View>
              }
            />
          )}
        />
      )}
    </AmbientBackground>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  search: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  list: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingTop: spacing.xs },
  thumb: { width: 42, height: 42, borderRadius: 21 },
  thumbEmpty: { backgroundColor: colors.ink(0.85), alignItems: 'center', justifyContent: 'center' },
  trailing: { alignItems: 'flex-end', gap: 4 },
  date: { fontSize: 11 },
});
