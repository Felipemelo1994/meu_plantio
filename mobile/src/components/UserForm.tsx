import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GlassButton, GlassInput, GlassSelect } from './glass';
import { PhotoPicker } from './PhotoPicker';
import { CoverHeader, SectionTitle } from './profile/ProfileView';
import { api, roleLabel, type Nucleo, type Role, type User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brand, fonts, spacing } from '@/theme/tokens';
import { useColors } from '@/theme/ThemeProvider';

export interface UserFormData {
  name: string;
  email: string;
  role: Role;
  nucleoId: string;
  password: string;
  avatarUrl: string | null;
}

/**
 * "Adicionar usuário" / "Editar usuário" no estilo do perfil: topo com a foto no anel sobre a capa e os campos
 * em seções (Dados pessoais, Acesso e Senha).
 */
export function UserForm({
  initial,
  submitLabel,
  canEditRole,
  onSubmit,
}: {
  initial?: User;
  submitLabel: string;
  canEditRole: boolean;
  onSubmit: (data: UserFormData) => Promise<void>;
}) {
  const colors = useColors();
  const { isGeneral, user: me } = useAuth();
  const [nucleos, setNucleos] = useState<Nucleo[]>([]);
  const [form, setForm] = useState<UserFormData>({
    name: initial?.name ?? '',
    email: initial?.email ?? '',
    role: initial?.role ?? 'MONITOR',
    nucleoId: initial?.nucleoId ?? '',
    password: '',
    avatarUrl: initial?.avatarUrl ?? null,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set =
    <K extends keyof UserFormData>(k: K) =>
    (v: UserFormData[K]) =>
      setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    api
      .nucleos()
      .then(setNucleos)
      .catch(() => {});
  }, []);

  const nucleoName = nucleos.find((n) => n.id === form.nucleoId)?.name ?? initial?.nucleo?.name;

  const submit = async () => {
    if (!initial && form.password.length < 6) return setError('A senha precisa ter pelo menos 6 caracteres');
    setSaving(true);
    setError(null);
    try {
      let avatarUrl = form.avatarUrl;
      if (avatarUrl && !avatarUrl.startsWith('http')) avatarUrl = (await api.upload(avatarUrl)).url;
      await onSubmit({ ...form, avatarUrl });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {/* Topo no estilo do perfil: a foto (toque para escolher) no anel sobre a capa; nome, cargo e núcleo acompanham o formulário */}
      <CoverHeader
        image={<PhotoPicker uri={form.avatarUrl} onPick={set('avatarUrl')} placeholder="person" size={112} />}
        title={form.name.trim() || (initial ? 'Editar usuário' : 'Novo usuário')}
        meta={[
          { icon: form.role !== 'MONITOR' ? 'ribbon' : 'leaf', color: colors.vivid(brand.greenLight), text: roleLabel[form.role] },
          ...(nucleoName ? [{ icon: 'location' as const, color: colors.accentInk, text: `Núcleo ${nucleoName}` }] : []),
        ]}
        about={form.email.trim() || (form.avatarUrl ? 'Toque na foto para trocar' : 'Toque no círculo para escolher uma foto')}
      />

      <SectionTitle>Dados pessoais</SectionTitle>
      <GlassInput label="Nome" placeholder="Ex.: Maria da Silva" value={form.name} onChangeText={set('name')} />
      <GlassInput
        label="E-mail"
        placeholder="nome@email.com"
        value={form.email}
        onChangeText={set('email')}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      {canEditRole ? (
        <>
          <SectionTitle>Acesso</SectionTitle>
          <GlassSelect<Role>
            label="Cargo"
            value={form.role}
            onChange={set('role')}
            // Só o Coordenador Geral define outro Coordenador Geral
            options={(Object.keys(roleLabel) as Role[])
              .filter((r) => isGeneral || r !== 'COORDENADOR_GERAL' || form.role === r)
              .map((r) => ({ value: r, label: roleLabel[r] }))}
          />
          <GlassSelect
            label="Núcleo"
            value={form.nucleoId}
            onChange={set('nucleoId')}
            placeholder="Selecione o núcleo"
            // O Coordenador Regional só escolhe núcleos da própria região
            // O Coordenador Geral pode ficar sem núcleo
            options={[
              ...(form.role === 'COORDENADOR_GERAL' ? [{ value: '', label: 'Sem núcleo', description: 'Coordenação geral' }] : []),
              ...nucleos
                .filter((n) => isGeneral || !me?.nucleo?.region || n.region?.id === me.nucleo.region.id)
                .map((n) => ({ value: n.id, label: n.name, description: n.region ? `${n.region.label} · ${n.region.name}` : undefined })),
            ]}
          />
        </>
      ) : null}
      <SectionTitle>Senha</SectionTitle>
      <GlassInput
        label={initial ? 'Nova senha (opcional)' : 'Senha'}
        value={form.password}
        onChangeText={set('password')}
        secureToggle
        placeholder={initial ? 'Deixe em branco para manter' : 'Mínimo de 6 caracteres'}
      />
      {error ? <Text style={[styles.error, { color: colors.vivid(brand.danger) }]}>{error}</Text> : null}
      <GlassButton title={submitLabel} onPress={submit} loading={saving} style={{ marginTop: spacing.sm }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  error: { fontFamily: fonts.medium, fontSize: 13, textAlign: 'center' },
});
