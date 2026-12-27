import { Redirect } from 'expo-router';
import { Stack } from 'expo-router/js-stack';
import { AmbientBackground } from '@/components/glass';
import { useSplashHold } from '@/components/splash/AppSplash';
import { useAuth } from '@/lib/auth';
import { authStackOptions } from '@/lib/transitions';
import { ForceScheme } from '@/theme/ThemeProvider';

export const unstable_settings = { anchor: 'login' };

/** A paisagem da abertura, bem apagada no fundo do login e do cadastro (o mesmo fundo do login do site). */
const landscape = require('../../../assets/images/splash-bg.png');

/*
 * Pilha em JavaScript (não a nativa): no Android, a pilha nativa apaga o conteúdo da tela que sai logo no início
 * da volta, e o que aparecia era uma tela preta. Aqui as duas telas ficam desenhadas até o fim da animação.
 * As telas de entrada são sempre escuras (a arte do logo foi feita para o fundo escuro), em qualquer tema.
 */
export default function AuthLayout() {
  const { user } = useAuth();
  // Logo após entrar, espera a animação de boas-vindas cobrir a tela antes de ir para a tela principal
  const hold = useSplashHold();
  if (user && !hold) return <Redirect href="/" />;
  return (
    <ForceScheme scheme="dark">
      <AmbientBackground shared art={landscape}>
        <Stack screenOptions={authStackOptions}>
          <Stack.Screen name="login" />
          <Stack.Screen name="register" />
        </Stack>
      </AmbientBackground>
    </ForceScheme>
  );
}
