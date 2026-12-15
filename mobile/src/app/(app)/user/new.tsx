import { router } from 'expo-router';
import { GlassHeader } from '@/components/glass';
import { UserForm } from '@/components/UserForm';
import { EmptyState, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function NewUserScreen() {
  const { isCoordinator, user } = useAuth();
  return (
    <Screen header={<GlassHeader title="Adicionar usuário" />}>
      {isCoordinator ? (
        <UserForm
          submitLabel="Criar"
          canEditRole
          onSubmit={async ({ password, avatarUrl, ...rest }) => {
            await api.createUser({ ...rest, nucleoId: rest.nucleoId || user!.nucleoId, password, avatarUrl });
            router.back();
          }}
        />
      ) : (
        <EmptyState icon="lock-closed-outline" title="Sem permissão" message="Apenas o coordenador regional pode adicionar usuários." />
      )}
    </Screen>
  );
}
