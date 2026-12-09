import { router, useLocalSearchParams } from 'expo-router';
import { PlantForm } from '@/components/PlantForm';
import { PlantLocationMap } from '@/components/PlantLocationMap';
import { HeroArt, HeroTitle, SheetScreen } from '@/components/sheet';
import { EmptyState, Loading } from '@/components/ui';
import { api } from '@/lib/api';
import { useFocusQuery } from '@/lib/useAsync';

export default function EditPlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error } = useFocusQuery(() => api.plant(id), id);
  const hasLocation = data?.latitude != null && data?.longitude != null;

  return (
    <SheetScreen
      title="Editar planta"
      heroHeight={0.34}
      hero={
        hasLocation ? (
          <PlantLocationMap latitude={data!.latitude!} longitude={data!.longitude!} label={data!.species} offset={0.0004} />
        ) : (
          <HeroArt icon="create-outline" />
        )
      }
      heroContent={<HeroTitle eyebrow={data?.species ?? 'Planta'} title="Editar planta" />}
    >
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
    </SheetScreen>
  );
}
