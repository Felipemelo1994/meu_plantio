import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackground, GlassButton, GlassModal } from '@/components/glass';
import { AuthButton, AuthField, AuthFooter, BrandTitle, authStyles } from '@/components/auth/AuthForm';
import { SectionTitle } from '@/components/profile/ProfileView';
import { Appear } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { KEYBOARD_OFFSET, useBottomInset } from '@/lib/insets';
import { fonts, spacing } from '@/theme/tokens';

/**
 * Login: o selo da marca direto sobre a paisagem apagada do fundo, título e apoio; abaixo, a seção
 * "Entrar na conta" com e-mail e senha, "Esqueceu a senha?", o botão Entrar e o link para criar conta.
 */
export default function LoginScreen() {
  const { signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const bottomInset = useBottomInset();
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
      {/* Rola sozinha até o campo em foco, logo acima do teclado */}
      <KeyboardAwareScrollView
        bottomOffset={KEYBOARD_OFFSET}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg, paddingBottom: bottomInset + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Topo: o selo da marca direto sobre a paisagem do fundo, título e apoio */}
        <Appear index={0} style={styles.header}>
          <BrandTitle />
          <View style={styles.identity}>
            <Text style={styles.title}>Bem-vindo de volta</Text>
            <Text style={styles.about}>Informe seu e-mail e senha para continuar</Text>
          </View>
        </Appear>

        <Appear index={1} style={styles.fields}>
          <SectionTitle>Entrar na conta</SectionTitle>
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
      </KeyboardAwareScrollView>

      <GlassModal
        visible={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Esqueceu a senha?"
        icon="key"
        iconColor="#EFA000"
        description="Peça ao coordenador regional do seu núcleo para redefinir sua senha em Gerenciar Usuários."
        actions={<GlassButton style={styles.flex} title="Entendi" onPress={() => setForgotOpen(false)} />}
      />
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { alignItems: 'center', marginTop: spacing.xl },
  identity: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  title: { color: '#fff', fontFamily: fonts.semibold, fontSize: 26, lineHeight: 34, textAlign: 'center' },
  about: { color: 'rgba(255,255,255,0.6)', fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, gap: spacing.xl },
  fields: { gap: spacing.lg },
  forgot: { alignSelf: 'flex-end', marginTop: -spacing.xs },
  actions: { gap: spacing.md },
});
