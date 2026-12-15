import { Redirect } from 'expo-router';
import { Stack } from 'expo-router/js-stack';
import { AmbientBackground } from '@/components/glass';
import { useSplashHold } from '@/components/LoginSplash';
import { useAuth } from '@/lib/auth';
import { authStackOptions } from '@/lib/transitions';

export const unstable_settings = { anchor: 'login' };

/*
 * Pilha em JavaScript (não a nativa): no Android, a pilha nativa apaga o conteúdo da tela que sai logo no início
 * da volta, e o que aparecia era uma tela preta. Aqui as duas telas ficam desenhadas até o fim da animação.
 */
export default function AuthLayout() {
  const { user } = useAuth();
  // Logo após entrar, espera a animação de boas-vindas cobrir a tela antes de ir para a tela principal
  const hold = useSplashHold();
  if (user && !hold) return <Redirect href="/" />;
  return (
    <AmbientBackground shared>
      <Stack screenOptions={authStackOptions}>
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
      </Stack>
    </AmbientBackground>
  );
}
