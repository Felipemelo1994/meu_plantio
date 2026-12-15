import { MapSheet } from '@/components/MapSheet';
import { PlantForm } from '@/components/PlantForm';
import { api, type Plant } from '@/lib/api';

/**
 * "Adicionar planta" dentro da tela principal: o formulário sobe de baixo num painel que cobre a tela toda (dá
 * para baixá-lo e ver o mapa), como os detalhes, em vez de abrir outra tela. Ao salvar, `onCreated` recebe a planta nova (a tela abre os detalhes dela).
 */
export function AddPlantPanel({
  top,
  fullTop,
  onClose,
  onCreated,
}: {
  top: number;
  fullTop: number;
  onClose: () => void;
  onCreated: (p: Plant) => void;
}) {
  return (
    <MapSheet title="Adicionar planta" top={top} fullTop={fullTop} onClose={onClose} initialExpanded>
      <PlantForm submitLabel="Adicionar" onSubmit={async (data) => onCreated(await api.createPlant(data))} />
    </MapSheet>
  );
}
