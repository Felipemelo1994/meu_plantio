import { useState } from 'react';
import { MapSheet } from '@/components/MapSheet';
import { PlantDetailContent, PlantDetailModals, type ModalKind } from '@/components/PlantDetail';
import { RoundButton } from '@/components/sheet';
import { QR_ICON } from '@/components/AppIcon';
import { EmptyState, Loading } from '@/components/ui';
import { api, type Plant } from '@/lib/api';
import { useFocusQuery } from '@/lib/useAsync';

/**
 * Detalhes da planta dentro da tela principal: em vez de abrir outra tela, um painel sobe de baixo por cima do
 * mapa (que continua à mostra acima dele, com a planta no centro), com o mesmo conteúdo e os mesmos botões da
 * tela de detalhes. Na barra do topo: voltar, o nome da planta, QR Code e editar.
 */
export function PlantDetailPanel({
  plantId,
  top,
  fullTop,
  onClose,
  onChanged,
  onEdit,
}: {
  plantId: string;
  top: number;
  fullTop: number;
  onClose: () => void;
  /** A planta mudou (adubada, finalizada): a tela principal recarrega a lista e o mapa. */
  onChanged: (p: Plant) => void;
  /** Editar: abre o formulário num painel por cima deste. */
  onEdit: () => void;
}) {
  const { data: plant, setData, loading, error } = useFocusQuery(() => api.plant(plantId), plantId);
  const [modal, setModal] = useState<ModalKind>(null);
  const finished = plant?.status === 'FINALIZADA';

  const change = (p: Plant) => {
    setData(p);
    onChanged(p);
  };

  return (
    <MapSheet
      title={plant?.species ?? ''}
      top={top}
      fullTop={fullTop}
      // Abre já cobrindo a tela toda, como Usuários e o perfil (arrastando o topo para baixo, o mapa aparece)
      initialExpanded
      onClose={onClose}
      right={
        plant ? (
          <>
            <RoundButton icon={QR_ICON} label="Ver QR Code" onPress={() => setModal('qr')} />
            {!finished ? <RoundButton icon="create-outline" label="Editar planta" onPress={onEdit} /> : null}
          </>
        ) : undefined
      }
      overlay={plant ? <PlantDetailModals plant={plant} modal={modal} onClose={() => setModal(null)} onChange={change} /> : null}
    >
      {plant ? (
        <PlantDetailContent plant={plant} onAction={setModal} />
      ) : loading ? (
        <Loading />
      ) : (
        <EmptyState icon="alert-circle-outline" title="Planta não encontrada" message={error ?? undefined} />
      )}
    </MapSheet>
  );
}
