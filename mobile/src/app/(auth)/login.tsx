import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, type TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackground, GlassButton, GlassModal } from '@/components/glass';
import { AuthButton, AuthField, AuthFooter, AuthTitle, BrandTitle, authStyles } from '@/components/auth/AuthForm';
import { Appear } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { spacing } from '@/theme/tokens';

/** Login: nome MeuPlantio em letras de carimbo (com o logo no O), e-mail e senha em campos de pílula, "Esqueceu a senha?", botão Entrar e link para criar conta. */
export default function LoginScreen() {
  const { signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextInputInstance>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  const submit = async () => {
    if (!email || !password) return setError('Preencha e-mail e senha');
    setLoading(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível entrar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AmbientBackground>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + spacing.xl }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Appear index={0} style={styles.header}>
            <AuthTitle title={<BrandTitle />} subtitle="Informe seu e-mail e senha para continuar" />
          </Appear>

          <Appear index={1} style={styles.fields}>
            <AuthField
              label="E-mail"
              icon="mail-outline"
              placeholder="Endereço de e-mail"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <AuthField
              ref={passwordRef}
              label="Senha"
              icon="lock-closed-outline"
              placeholder="Digite sua senha"
              value={password}
              onChangeText={setPassword}
              secureToggle
              autoComplete="password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            <Text style={[authStyles.link, styles.forgot]} onPress={() => setForgotOpen(true)} suppressHighlighting>
              Esqueceu a senha?
            </Text>
          </Appear>

          <Appear index={2} style={styles.actions}>
            {error ? <Text style={authStyles.error}>{error}</Text> : null}
            <AuthButton title="Entrar" onPress={submit} loading={loading} />
          </Appear>

          <Appear index={3}>
            <AuthFooter text="Não tem uma conta?" action="Criar conta" onPress={() => router.push('/register')} />
          </Appear>
        </ScrollView>
      </KeyboardAvoidingView>

      <GlassModal
        visible={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Esqueceu a senha?"
        description="Peça ao coordenador regional do seu núcleo para redefinir sua senha em Gerenciar Usuários."
        actions={<GlassButton style={styles.flex} title="Entendi" onPress={() => setForgotOpen(false)} />}
      />
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { alignItems: 'center', gap: spacing.lg },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl, gap: spacing.xxl },
  fields: { gap: spacing.lg },
  forgot: { alignSelf: 'flex-end', marginTop: -spacing.xs },
  actions: { gap: spacing.md },
});
