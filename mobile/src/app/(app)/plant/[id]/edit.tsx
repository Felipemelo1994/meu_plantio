import { router, useLocalSearchParams } from 'expo-router';
import { GlassHeader } from '@/components/glass';
import { PlantForm } from '@/components/PlantForm';
import { EmptyState, Loading, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { useFocusQuery } from '@/lib/useAsync';

export default function EditPlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error } = useFocusQuery(() => api.plant(id), id);

  return (
    <Screen header={<GlassHeader title="Editar planta" />}>
      {loading ? (
        <Loading />
      ) : data ? (
        <PlantForm
          initial={data}
          submitLabel="Salvar"
          onSubmit={async (body) => {
            await api.updatePlant(id, body);
            router.back();
          }}
        />
      ) : (
        <EmptyState icon="alert-circle-outline" title="Planta não encontrada" message={error ?? undefined} />
      )}
    </Screen>
  );
}
