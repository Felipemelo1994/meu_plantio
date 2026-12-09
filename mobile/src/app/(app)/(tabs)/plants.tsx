import { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { GlassButton, GlassInput } from '@/components/glass';
import { plantPoints, PlantsOverviewMap } from '@/components/PlantLocationMap';
import { HeroTitle, RoundButton, SheetChip, SheetScreen } from '@/components/sheet';
import { EmptyState, IconCircle, ListRow, Loading, StatusBadge, statusMeta } from '@/components/ui';
import { api, type FertilizationStatus } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, spacing, type as t } from '@/theme/tokens';

type Filter = 'TODAS' | FertilizationStatus;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'TODAS', label: 'Todas' },
  { key: 'ADUBADA', label: 'Adubadas' },
  { key: 'PROXIMA', label: 'Próximas' },
  { key: 'NAO_ADUBADA', label: 'Não adubadas' },
];

/** Gerenciar Plantio: mapa com as plantas no topo; busca, filtro por status e lista no cartão. */
export default function PlantsScreen() {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('TODAS');
  const { data, loading, refreshing, reload, error } = useFocusQuery(() => api.plants(q), q);

  const all = useMemo(() => data ?? [], [data]);
  const list = useMemo(() => (filter === 'TODAS' ? all : all.filter((p) => p.fertilizationStatus === filter)), [all, filter]);
  const points = useMemo(() => plantPoints(list), [list]);

  return (
    <SheetScreen
      withTabBar
      back={false}
      heroHeight={0.42}
      title="Gerenciar Plantio"
      refreshing={refreshing}
      onRefresh={reload}
      hero={<PlantsOverviewMap points={points} />}
      right={<RoundButton icon="add" label="Adicionar planta" onPress={() => router.push('/plant/new')} />}
      heroContent={
        <HeroTitle
          eyebrow="Gerenciar"
          title="Plantio"
          subtitle={data ? `${list.length} ${list.length === 1 ? 'planta' : 'plantas'} no mapa` : undefined}
        />
      }
    >
      <GlassInput
        label="Pesquisar"
        placeholder="Nome da planta"
        value={q}
        onChangeText={setQ}
        returnKeyType="search"
        trailing={<Ionicons name="search" size={20} color={colors.textMuted} style={{ marginRight: 6 }} />}
      />

      <View style={styles.chips}>
        {FILTERS.map((f) => {
          const count = f.key === 'TODAS' ? all.length : all.filter((p) => p.fertilizationStatus === f.key).length;
          return (
            <SheetChip
              key={f.key}
              label={`${f.label} ${count}`}
              color={f.key === 'TODAS' ? undefined : statusMeta[f.key].color}
              active={filter === f.key}
              onPress={() => setFilter(f.key)}
            />
          );
        })}
      </View>

      {loading ? (
        <Loading />
      ) : list.length ? (
        <View>
          {list.map((item, index) => (
            <ListRow
              key={item.id}
              separator={index > 0}
              title={item.species}
              subtitle={item.planterName}
              onPress={() => router.push({ pathname: '/plant/[id]', params: { id: item.id } })}
              leading={item.photoUrl ? <Image source={{ uri: item.photoUrl }} style={styles.thumb} /> : <IconCircle icon="leaf" color={brand.accent} />}
              trailing={
                <View style={styles.trailing}>
                  <StatusBadge status={item.fertilizationStatus} compact />
                  <Text style={[styles.date, { color: colors.textMuted }]}>{formatDate(item.plantedAt)}</Text>
                </View>
              }
            />
          ))}
        </View>
      ) : (
        <View style={{ gap: spacing.lg }}>
          <EmptyState
            icon="leaf-outline"
            title={error ? 'Erro ao carregar' : q || filter !== 'TODAS' ? 'Nenhuma planta encontrada' : 'Nenhuma planta ainda'}
            message={error ?? (q || filter !== 'TODAS' ? undefined : 'Cadastre a primeira planta do seu plantio.')}
          />
          {!q && filter === 'TODAS' ? <GlassButton title="Adicionar planta" onPress={() => router.push('/plant/new')} /> : null}
        </View>
      )}
      {error && list.length ? <Text style={[t.caption, { color: brand.danger }]}>{error}</Text> : null}
    </SheetScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  thumb: { width: 44, height: 44, borderRadius: 22 },
  trailing: { alignItems: 'flex-end', gap: 4 },
  date: { fontSize: 11 },
});
