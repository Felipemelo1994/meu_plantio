import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { GlassButton, GlassHeader, GlassInput, GlassSelect, GlassSurface } from '@/components/glass';
import { Screen } from '@/components/ui';
import { api, type Nucleo } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, spacing, type as t } from '@/theme/tokens';

/** Criar conta (V1.0 "Android Small - 33"). Novas contas entram como Monitor. */
export default function RegisterScreen() {
  const { signUp } = useAuth();
  const { colors } = useTheme();
  const [nucleos, setNucleos] = useState<Nucleo[]>([]);
  const [form, setForm] = useState({ name: '', email: '', nucleoId: '', password: '', confirmPassword: '' });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    api.nucleos().then(setNucleos).catch((e) => setError(e.message));
  }, []);

  const submit = async () => {
    if (form.password !== form.confirmPassword) return setError('As senhas não conferem');
    setLoading(true);
    setError(null);
    try {
      await signUp(form);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível criar a conta');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="Criar conta" />}>
      <GlassSurface radius={28} style={styles.card}>
        <GlassInput label="Nome" value={form.name} onChangeText={set('name')} autoComplete="name" />
        <GlassInput label="E-mail" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
        <GlassSelect
          label="Núcleo"
          value={form.nucleoId}
          onChange={set('nucleoId')}
          options={nucleos.map((n) => ({ value: n.id, label: n.name }))}
          placeholder="Selecione seu núcleo"
        />
        <GlassInput label="Senha" value={form.password} onChangeText={set('password')} secureToggle />
        <GlassInput label="Confirmar senha" value={form.confirmPassword} onChangeText={set('confirmPassword')} secureToggle />
        <Text style={[t.caption, { color: colors.textMuted }]}>
          Sua conta é criada com o cargo de Monitor. O coordenador regional pode alterar depois.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <GlassButton title="Cadastrar" onPress={submit} loading={loading} />
      </GlassSurface>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.xl, gap: spacing.md },
  error: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: 'center' },
});
