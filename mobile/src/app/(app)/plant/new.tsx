import { router } from 'expo-router';
import { GlassHeader } from '@/components/glass';
import { PlantForm } from '@/components/PlantForm';
import { Screen } from '@/components/ui';
import { api } from '@/lib/api';

export default function NewPlantScreen() {
  return (
    <Screen header={<GlassHeader title="Adicionar Planta" />}>
      <PlantForm
        submitLabel="Adicionar"
        onSubmit={async (data) => {
          const plant = await api.createPlant(data);
          router.replace({ pathname: '/plant/[id]', params: { id: plant.id } });
        }}
      />
    </Screen>
  );
}
