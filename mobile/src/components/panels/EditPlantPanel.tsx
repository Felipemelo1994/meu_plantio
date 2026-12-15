import { MapSheet } from '@/components/MapSheet';
import { PlantForm } from '@/components/PlantForm';
import { EmptyState, Loading } from '@/components/ui';
import { api, type Plant } from '@/lib/api';
import { useFocusQuery } from '@/lib/useAsync';

/** Editar planta: o formulário sobe num painel que cobre a tela toda, por cima dos detalhes. */
export function EditPlantPanel({
  plantId,
  top,
  fullTop,
  onClose,
  onSaved,
}: {
  plantId: string;
  top: number;
  fullTop: number;
  onClose: () => void;
  onSaved: (p: Plant) => void;
}) {
  const { data, loading, error } = useFocusQuery(() => api.plant(plantId), plantId);
  return (
    <MapSheet title="Editar planta" top={top} fullTop={fullTop} onClose={onClose} initialExpanded>
      {data ? (
        <PlantForm initial={data} submitLabel="Salvar" onSubmit={async (body) => onSaved(await api.updatePlant(plantId, body))} />
      ) : loading ? (
        <Loading />
      ) : (
        <EmptyState icon="alert-circle-outline" title="Planta não encontrada" message={error ?? undefined} />
      )}
    </MapSheet>
  );
}
