import { router } from 'expo-router';
import { PlantForm } from '@/components/PlantForm';
import { HeroArt, HeroTitle, SheetScreen } from '@/components/sheet';
import { api } from '@/lib/api';

export default function NewPlantScreen() {
  return (
    <SheetScreen
      title="Adicionar planta"
      heroHeight={0.34}
      hero={<HeroArt icon="leaf" />}
      heroContent={<HeroTitle eyebrow="Novo registro" title="Adicionar planta" subtitle="Foto, local e adubamento da muda" />}
    >
      <PlantForm
        submitLabel="Adicionar"
        onSubmit={async (data) => {
          const plant = await api.createPlant(data);
          router.replace({ pathname: '/plant/[id]', params: { id: plant.id } });
        }}
      />
    </SheetScreen>
  );
}
