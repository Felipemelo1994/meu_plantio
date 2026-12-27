import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AppIcon } from '@/components/AppIcon';
import { GlassButton, GlassHeader, GlassModal } from './glass';
import { UserForm } from './UserForm';
import { Avatar, EmptyState, InfoCard, Loading, Screen } from './ui';
import { api, roleLabel } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, spacing, type as t } from '@/theme/tokens';

/**
 * "Info do usuário" / "Perfil" (V2.0 "Android Small - 4", V1.0 11/12) com edição inline.
 * `self` = tela de perfil do usuário logado (mostra Logout).
 */
export function UserDetail({ userId, self }: { userId: string; self?: boolean }) {
  const { user: me, isCoordinator, signOut, refresh } = useAuth();
  const { colors } = useTheme();
  const { data: user, setData, loading, error } = useFocusQuery(() => api.user(userId), userId);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canEdit = isCoordinator || me?.id === userId;
  const title = self ? 'Perfil' : editing ? 'Editar usuário' : 'Informações do usuário';

  if (loading) return <Screen header={<GlassHeader title={title} />}><Loading /></Screen>;
  if (!user) {
    return (
      <Screen header={<GlassHeader title={title} />}>
        <EmptyState icon="person-outline" title="Usuário não encontrado" message={error ?? undefined} />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <GlassHeader
          title={title}
          right={
            canEdit && !editing ? (
              <AppIcon name="pencil" size={22} color={brand.green} onPress={() => setEditing(true)} accessibilityLabel="Editar" />
            ) : undefined
          }
        />
      }
    >
      {editing ? (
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
        <>
          <View style={styles.hero}>
            <Avatar name={user.name} uri={user.avatarUrl} size={110} />
            <Text style={[t.title, { color: colors.text }]}>{user.name}</Text>
            <Text style={[t.body, { color: colors.vivid(brand.green) }]}>{roleLabel[user.role]}</Text>
          </View>
          <InfoCard
            title="Dados pessoais"
            rows={[
              ['Nome:', user.name],
              ['E-mail:', user.email],
              ['Cargo:', roleLabel[user.role]],
              ['Núcleo:', user.nucleo?.name ?? 'Coordenação geral'],
            ]}
          />
          {self ? <GlassButton variant="danger" title="Logout" onPress={() => void signOut()} /> : null}
          {!self && isCoordinator && me?.id !== user.id ? (
            <GlassButton variant="secondary" title="Remover usuário" onPress={() => setConfirmDelete(true)} />
          ) : null}
        </>
      )}

      <GlassModal
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Remover usuário"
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
                  router.back();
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.md },
});
