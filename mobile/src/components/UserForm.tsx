import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GlassButton, GlassInput, GlassSelect } from './glass';
import { PhotoPicker } from './PhotoPicker';
import { api, roleLabel, type Nucleo, type Role, type User } from '@/lib/api';
import { brand, fonts, spacing } from '@/theme/tokens';

export interface UserFormData {
  name: string;
  email: string;
  role: Role;
  nucleoId: string;
  password: string;
  avatarUrl: string | null;
}

/** "Adicionar usuário" / "Editar" (V1.0 "Android Small - 9/10/21"). */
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
  const set = <K extends keyof UserFormData>(k: K) => (v: UserFormData[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    api.nucleos().then(setNucleos).catch(() => {});
  }, []);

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
      <PhotoPicker uri={form.avatarUrl} onPick={set('avatarUrl')} placeholder="person" size={120} />
      <GlassInput label="Nome" value={form.name} onChangeText={set('name')} />
      <GlassInput label="E-mail" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
      {canEditRole ? (
        <>
          <GlassSelect<Role>
            label="Cargo"
            value={form.role}
            onChange={set('role')}
            options={(Object.keys(roleLabel) as Role[]).map((r) => ({ value: r, label: roleLabel[r] }))}
          />
          <GlassSelect
            label="Núcleo"
            value={form.nucleoId}
            onChange={set('nucleoId')}
            placeholder="Selecione o núcleo"
            options={nucleos.map((n) => ({ value: n.id, label: n.name }))}
          />
        </>
      ) : null}
      <GlassInput
        label={initial ? 'Nova senha (opcional)' : 'Senha'}
        value={form.password}
        onChangeText={set('password')}
        secureToggle
        placeholder={initial ? 'Deixe em branco para manter' : undefined}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <GlassButton title={submitLabel} onPress={submit} loading={saving} style={{ marginTop: spacing.sm }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  error: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: 'center' },
});
