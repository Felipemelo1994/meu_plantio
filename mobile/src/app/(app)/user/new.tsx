import { router } from 'expo-router';
import { HeroArt, HeroTitle, SheetScreen } from '@/components/sheet';
import { UserForm } from '@/components/UserForm';
import { EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function NewUserScreen() {
  const { isCoordinator, user } = useAuth();
  return (
    <SheetScreen
      title="Adicionar usuário"
      heroHeight={0.34}
      hero={<HeroArt icon="person-add" />}
      heroContent={<HeroTitle eyebrow={`Núcleo ${user?.nucleo.name ?? ''}`} title="Adicionar usuário" subtitle="Monitor ou coordenador do plantio" />}
    >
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
    </SheetScreen>
  );
}
