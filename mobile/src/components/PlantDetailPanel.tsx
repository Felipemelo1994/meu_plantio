import { useState } from 'react';
import { MapSheet } from '@/components/MapSheet';
import { PlantDetailContent, PlantDetailModals, type ModalKind } from '@/components/PlantDetail';
import { RoundButton } from '@/components/sheet';
import { QR_ICON } from '@/components/AppIcon';
import { EmptyState, Loading } from '@/components/ui';
import { api, type Plant } from '@/lib/api';
import { useAuth } from '@/lib/auth';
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
  expanded = true,
  onClose,
  onChanged,
  onEdit,
}: {
  plantId: string;
  top: number;
  fullTop: number;
  /** Abre cobrindo a tela toda (padrão) ou na altura do meio, com o mapa à mostra. */
  expanded?: boolean;
  onClose: () => void;
  /** A planta mudou (adubada, finalizada): a tela principal recarrega a lista e o mapa. */
  onChanged: (p: Plant) => void;
  /** Editar: abre o formulário num painel por cima deste. */
  onEdit: () => void;
}) {
  const { data: plant, setData, loading, error } = useFocusQuery(() => api.plant(plantId), plantId);
  const [modal, setModal] = useState<ModalKind>(null);
  const finished = plant?.status === 'FINALIZADA';
  // Planta de outro núcleo (Coordenador olhando outra região ou núcleo): só para ver
  const { user } = useAuth();
  const readOnly = !!plant && !!user && plant.nucleo.id !== user.nucleoId;

  const change = (p: Plant) => {
    setData(p);
    onChanged(p);
  };

  return (
    <MapSheet
      title={plant?.species ?? ''}
      top={top}
      fullTop={fullTop}
      // Abre cobrindo a tela toda, como Usuários e o perfil (arrastando o topo para baixo, o mapa aparece);
      // trocando de planta pelo mapa, abre baixo, com o mapa à mostra
      initialExpanded={expanded}
      onClose={onClose}
      right={
        plant ? (
          <>
            <RoundButton icon={QR_ICON} label="Ver QR Code" onPress={() => setModal('qr')} />
            {!finished && !readOnly ? <RoundButton icon="create-outline" label="Editar planta" onPress={onEdit} /> : null}
          </>
        ) : undefined
      }
      overlay={plant ? <PlantDetailModals plant={plant} modal={modal} onClose={() => setModal(null)} onChange={change} /> : null}
    >
      {plant ? (
        <PlantDetailContent plant={plant} onAction={setModal} readOnly={readOnly} />
      ) : loading ? (
        <Loading />
      ) : (
        <EmptyState icon="alert-circle-outline" title="Planta não encontrada" message={error ?? undefined} />
      )}
    </MapSheet>
  );
}
