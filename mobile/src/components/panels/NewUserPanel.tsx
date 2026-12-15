import { MapSheet } from '@/components/MapSheet';
import { UserForm } from '@/components/UserForm';
import { EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Adicionar usuário: o formulário sobe num painel que cobre a tela toda. Só o coordenador pode criar. */
export function NewUserPanel({
  top,
  fullTop,
  onClose,
  onCreated,
}: {
  top: number;
  fullTop: number;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { isCoordinator, user } = useAuth();
  return (
    <MapSheet title="Adicionar usuário" top={top} fullTop={fullTop} onClose={onClose} initialExpanded>
      {isCoordinator ? (
        <UserForm
          submitLabel="Criar"
          canEditRole
          onSubmit={async ({ password, avatarUrl, ...rest }) => {
            await api.createUser({ ...rest, nucleoId: rest.nucleoId || user!.nucleoId, password, avatarUrl });
            onCreated();
          }}
        />
      ) : (
        <EmptyState icon="lock-closed-outline" title="Sem permissão" message="Apenas o coordenador regional pode adicionar usuários." />
      )}
    </MapSheet>
  );
}
