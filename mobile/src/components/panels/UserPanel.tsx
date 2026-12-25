import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { GlassButton, GlassModal } from '@/components/glass';
import { MapSheet } from '@/components/MapSheet';
import { RoundButton } from '@/components/sheet';
import { ProfileView } from '@/components/profile/ProfileView';
import { UserForm } from '@/components/UserForm';
import { EmptyState, Loading } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useColors } from '@/theme/ThemeProvider';
import { useFocusQuery } from '@/lib/useAsync';
import { brand, type as t } from '@/theme/tokens';

/**
 * "Info do usuário" / "Perfil" num painel sobre o mapa (ver `ProfileView`): capa, foto, nome, estatísticas e dados.
 * Edição no próprio painel. `self` = perfil do usuário logado (sair fica em Ajustes).
 */
export function UserPanel({
  userId,
  self,
  top,
  fullTop,
  onClose,
  onDeleted,
}: {
  userId: string;
  self?: boolean;
  top: number;
  fullTop: number;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const { user: me, isCoordinator, refresh } = useAuth();
  const colors = useColors();
  const { data: user, setData, loading, error } = useFocusQuery(() => api.user(userId), userId);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canEdit = isCoordinator || me?.id === userId;
  const canDelete = !self && isCoordinator && me?.id !== userId;

  return (
    <MapSheet
      title={editing ? 'Editar usuário' : self ? 'Perfil' : (user?.name ?? 'Usuário')}
      top={top}
      fullTop={fullTop}
      // Abre já cobrindo a tela toda, como Usuários e Ajustes
      initialExpanded
      // Editando, voltar só cancela a edição
      onClose={editing ? () => setEditing(false) : onClose}
      right={
        canEdit && user && !editing ? <RoundButton icon="create-outline" label="Editar" onPress={() => setEditing(true)} /> : undefined
      }
      overlay={
        user ? (
          <GlassModal
            visible={confirmDelete}
            onClose={() => setConfirmDelete(false)}
            title="Remover usuário"
            icon="trash"
            iconColor={brand.danger}
            description={`Deseja realmente remover ${user.name}? Essa ação não pode ser desfeita.`}
            actions={
              <>
                <GlassButton style={styles.flex} variant="secondary" title="Cancelar" onPress={() => setConfirmDelete(false)} />
                <GlassButton
                  style={styles.flex}
                  variant="danger"
                  title="Remover"
                  onPress={async () => {
                    try {
                      await api.deleteUser(user.id);
                      setConfirmDelete(false);
                      onDeleted?.();
                    } catch (e) {
                      setDeleteError(e instanceof Error ? e.message : 'Erro ao remover');
                    }
                  }}
                />
              </>
            }
          >
            {deleteError ? <Text style={[t.caption, { color: colors.vivid(brand.danger) }]}>{deleteError}</Text> : null}
          </GlassModal>
        ) : null
      }
    >
      {!user ? (
        loading ? (
          <Loading />
        ) : (
          <EmptyState icon="person-outline" title="Usuário não encontrado" message={error ?? undefined} />
        )
      ) : editing ? (
        <UserForm
          initial={user}
          submitLabel="Salvar"
          canEditRole={isCoordinator}
          onSubmit={async ({ password, ...rest }) => {
            const updated = await api.updateUser(user.id, { ...rest, ...(password ? { password } : {}) });
            setData(updated);
            if (me?.id === user.id) await refresh();
            setEditing(false);
          }}
        />
      ) : (
        <ProfileView
          user={user}
          footer={canDelete ? <GlassButton variant="danger" title="Remover usuário" onPress={() => setConfirmDelete(true)} /> : null}
        />
      )}
    </MapSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
