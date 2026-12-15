import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackground, GlassSelect } from '@/components/glass';
import { AuthButton, AuthField, AuthFooter, AuthPressField, AuthTitle, authStyles } from '@/components/auth/AuthForm';
import { Appear } from '@/components/ui';
import { api, type Nucleo } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fonts, spacing } from '@/theme/tokens';

/** Criar conta: mesmo layout do login. Novas contas entram como Monitor. */
export default function RegisterScreen() {
  const { signUp } = useAuth();
  const insets = useSafeAreaInsets();
  const [nucleos, setNucleos] = useState<Nucleo[]>([]);
  const [form, setForm] = useState({ name: '', email: '', nucleoId: '', password: '', confirmPassword: '' });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    api
      .nucleos()
      .then(setNucleos)
      .catch((e) => setError(e.message));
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

  const goToLogin = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  return (
    <AmbientBackground>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + spacing.xl }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Appear index={0}>
            <AuthTitle title="Criar uma conta" subtitle="Informe seus dados, escolha seu núcleo e defina uma senha" />
          </Appear>

          <Appear index={1} style={styles.fields}>
            <AuthField
              label="Nome"
              icon="person-outline"
              placeholder="Seu nome completo"
              value={form.name}
              onChangeText={set('name')}
              autoComplete="name"
            />
            <AuthField
              label="E-mail"
              icon="mail-outline"
              placeholder="Endereço de e-mail"
              value={form.email}
              onChangeText={set('email')}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
            />
            <GlassSelect
              label="Núcleo"
              value={form.nucleoId}
              onChange={set('nucleoId')}
              options={nucleos.map((n) => ({
                value: n.id,
                label: n.name,
                description: n.region ? `${n.region.label} · ${n.region.name}` : undefined,
              }))}
              renderField={({ selectedLabel, open }) => (
                <AuthPressField
                  label="Núcleo"
                  icon="business-outline"
                  value={selectedLabel}
                  placeholder="Selecione seu núcleo"
                  onPress={open}
                />
              )}
            />
            <AuthField
              label="Senha"
              icon="lock-closed-outline"
              placeholder="Digite uma senha"
              value={form.password}
              onChangeText={set('password')}
              secureToggle
              autoComplete="new-password"
            />
            <AuthField
              label="Confirmar senha"
              icon="lock-closed-outline"
              placeholder="Confirme a senha"
              value={form.confirmPassword}
              onChangeText={set('confirmPassword')}
              secureToggle
              autoComplete="new-password"
            />
            <Text style={styles.note}>Sua conta é criada com o cargo de Monitor. O coordenador regional pode alterar depois.</Text>
          </Appear>

          <Appear index={2} style={styles.actions}>
            {error ? <Text style={authStyles.error}>{error}</Text> : null}
            <AuthButton title="Criar conta" onPress={submit} loading={loading} />
          </Appear>

          <Appear index={3}>
            <AuthFooter text="Já tem uma conta?" action="Entrar" onPress={goToLogin} />
          </Appear>
        </ScrollView>
      </KeyboardAvoidingView>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl, gap: spacing.xxl },
  fields: { gap: spacing.lg },
  note: { color: '#9AA19D', fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
  actions: { gap: spacing.md },
});
