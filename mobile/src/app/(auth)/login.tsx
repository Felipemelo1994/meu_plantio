import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientBackground, GlassButton, GlassInput, GlassModal, GlassSurface } from '@/components/glass';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, spacing, type as t } from '@/theme/tokens';

/** Login (V1.0 "Android Small - 1"): logo, e-mail, senha, esqueci minha senha e cadastro. */
export default function LoginScreen() {
  const { signIn } = useAuth();
  const { colors } = useTheme();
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
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 48 }]} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <GlassSurface radius={48} style={styles.logo}>
              <Ionicons name="leaf" size={52} color={brand.green} />
            </GlassSurface>
            <Text style={[t.title, styles.appName]}>Meu Plantio</Text>
            <Text style={[t.body, { color: colors.textMuted }]}>Gestão do plantio do seu núcleo</Text>
          </View>

          <GlassSurface radius={28} style={styles.card}>
            <Text style={[t.heading, { color: colors.text }]}>Entrar</Text>
            <GlassInput
              label="E-mail"
              placeholder="seu@email.com"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <GlassInput
              ref={passwordRef}
              label="Senha"
              placeholder="••••••"
              value={password}
              onChangeText={setPassword}
              secureToggle
              autoComplete="password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            <Text style={[styles.link, { alignSelf: 'flex-end' }]} onPress={() => setForgotOpen(true)}>
              Esqueci minha senha
            </Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <GlassButton title="Entrar" onPress={submit} loading={loading} />
          </GlassSurface>

          <Text style={[t.body, styles.footer, { color: colors.textSecondary }]}>
            Não tem conta?{' '}
            <Link href="/register" style={styles.link}>
              Cadastre-se aqui
            </Link>
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <GlassModal
        visible={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Esqueci minha senha"
        description="Peça ao coordenador regional do seu núcleo para redefinir sua senha em Gerenciar Usuários."
        actions={<GlassButton style={styles.flex} title="Entendi" onPress={() => setForgotOpen(false)} />}
      />
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.xl, gap: spacing.xl },
  brand: { alignItems: 'center', gap: spacing.xs },
  logo: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  appName: { color: brand.green, fontSize: 30, lineHeight: 38 },
  card: { padding: spacing.xl, gap: spacing.md },
  link: { color: brand.green, fontFamily: fonts.semibold, fontSize: 13 },
  error: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: 'center' },
  footer: { textAlign: 'center' },
});
