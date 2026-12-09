import { useState } from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassButton, GlassModal } from './glass';
import { DetailStack, DetailTitle, HeroArt, HeroTitle, RoundButton, SheetChip, SheetScreen } from './sheet';
import { UserForm } from './UserForm';
import { EmptyState, InfoCard, Loading } from './ui';
import { api, roleLabel } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFocusQuery } from '@/lib/useAsync';
import { brand, fonts, type as t } from '@/theme/tokens';

/** Iniciais grandes (quando o usuário não tem foto). */
function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

/**
 * "Info do usuário" / "Perfil" no layout de detalhe: arte no topo, foto ao centro com cartões
 * inclinados (cargo e núcleo), nome com selo, chips de ação e os dados num cartão. Edição inline.
 * `self` = tela de perfil do usuário logado (mostra Sair).
 */
export function UserDetail({ userId, self }: { userId: string; self?: boolean }) {
  const { user: me, isCoordinator, signOut, refresh } = useAuth();
  const { data: user, setData, loading, error } = useFocusQuery(() => api.user(userId), userId);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canEdit = isCoordinator || me?.id === userId;
  const canDelete = !self && isCoordinator && me?.id !== userId;
  const title = self ? 'Perfil' : editing ? 'Editar usuário' : 'Usuário';

  if (loading || !user) {
    return (
      <SheetScreen title={title} hero={<HeroArt icon="person" />} heroHeight={0.36}>
        {loading ? <Loading /> : <EmptyState icon="person-outline" title="Usuário não encontrado" message={error ?? undefined} />}
      </SheetScreen>
    );
  }

  const coordinator = user.role === 'COORDENADOR_REGIONAL';

  return (
    <SheetScreen
      title={editing ? 'Editar usuário' : user.name}
      hero={<HeroArt icon={coordinator ? 'ribbon-outline' : 'leaf-outline'} />}
      heroHeight={editing ? 0.3 : 0.36}
      heroContent={editing ? <HeroTitle eyebrow={user.name} title="Editar usuário" /> : undefined}
      left={editing ? <RoundButton icon="close" label="Cancelar edição" onPress={() => setEditing(false)} /> : undefined}
      right={canEdit && !editing ? <RoundButton icon="create-outline" label="Editar" onPress={() => setEditing(true)} /> : undefined}
      overlay={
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
          {deleteError ? <Text style={[t.caption, { color: brand.danger }]}>{deleteError}</Text> : null}
        </GlassModal>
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
      ) : null}

      {!editing ? (
        <DetailStack
          left={{ icon: coordinator ? 'ribbon' : 'leaf', value: coordinator ? 'Coord.' : 'Monitor', sub: 'cargo' }}
          right={{ icon: 'location', value: user.nucleo.name.split(' ')[0] ?? user.nucleo.name, sub: 'núcleo' }}
          center={
            user.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={styles.photo} accessibilityLabel={user.name} />
            ) : (
              <LinearGradient colors={['#2B8A55', '#0B2617']} style={[styles.photo, styles.photoEmpty]}>
                <Text style={styles.initials}>{initials(user.name)}</Text>
              </LinearGradient>
            )
          }
        />
      ) : null}

      {!editing ? (
        <DetailTitle
          title={user.name}
          seal={{ icon: 'checkmark', color: brand.greenLight, label: roleLabel[user.role] }}
          line={`${roleLabel[user.role]} · ${user.email}`}
          chips={
            <>
              {canEdit ? <SheetChip icon="create-outline" label="Editar" accent onPress={() => setEditing(true)} /> : null}
              {self ? <SheetChip icon="log-out-outline" label="Sair" color={brand.danger} onPress={() => void signOut()} /> : null}
              {canDelete ? <SheetChip icon="trash-outline" label="Remover" color={brand.danger} onPress={() => setConfirmDelete(true)} /> : null}
            </>
          }
        />
      ) : null}

      {!editing ? (
        <InfoCard
          title="Dados pessoais"
          rows={[
            ['Nome', user.name],
            ['E-mail', user.email],
            ['Cargo', roleLabel[user.role]],
            ['Núcleo', user.nucleo.name],
          ]}
        />
      ) : null}

      {!editing && self ? <GlassButton variant="danger" title="Sair da conta" onPress={() => void signOut()} /> : null}
    </SheetScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  photo: { width: 160, height: 160, borderRadius: 32 },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#fff', fontFamily: fonts.semibold, fontSize: 54, letterSpacing: 1 },
});
