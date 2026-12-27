import { useCallback, useEffect, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from '@expo-google-fonts/poppins';
import { RubikDirt_400Regular } from '@expo-google-fonts/rubik-dirt';
import { RootBlurTarget } from '@/components/glass/BlurTargets';
import { AppSplash, SplashHoldProvider, SplashStage, type SplashMode } from '@/components/splash/AppSplash';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { AuthProvider, useAuth } from '@/lib/auth';

SplashScreen.preventAutoHideAsync().catch(() => {});
// A splash nativa e a abertura animada são o mesmo preto: a troca não precisa de fade. No Android ele dura 400 ms
// depois que `hideAsync` volta, e escurecia o começo do desenho do logo.
SplashScreen.setOptions({ duration: 0 });

function RootNavigator() {
  const { loading, user } = useAuth();
  const { colors, shownScheme } = useTheme();

  // Abertura animada: ao abrir o app e quando alguém entra (sem sessão -> com sessão) com o app já aberto.
  // Ajuste de estado durante a renderização, como o React recomenda.
  const [splash, setSplash] = useState<SplashMode | null>('launch');
  const [covered, setCovered] = useState(false);
  const [prev, setPrev] = useState({ loading, signedIn: !!user });
  if (prev.loading !== loading || prev.signedIn !== !!user) {
    if (!prev.loading && !loading && !prev.signedIn && user) {
      setSplash('login');
      setCovered(false);
    }
    setPrev({ loading, signedIn: !!user });
  }
  const coverSplash = useCallback(() => setCovered(true), []);
  const endSplash = useCallback(() => setSplash(null), []);
  // Revelação da tela do app (1 = tela normal): a abertura anima de 0 a 1 no fim
  const reveal = useSharedValue(1);

  // A própria abertura esconde a splash nativa quando já está cobrindo a tela; isto é só uma garantia
  useEffect(() => {
    if (loading) return;
    const id = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 3000);
    return () => clearTimeout(id);
  }, [loading]);

  if (loading) return null;

  return (
    <>
      {/* Ícones escuros só no tema claro com alguém logado (as telas de entrada são sempre escuras) */}
      <StatusBar style={user && !splash && shownScheme === 'light' ? 'dark' : 'light'} />
      {/* Os layouts (app) e (auth) redirecionam conforme a sessão; a troca entre eles é um fade suave.
          Tudo fica dentro do alvo de desfoque da raiz, que o vidro dos modais desfoca por trás. */}
      <SplashHoldProvider value={splash === 'login' && !covered}>
        <SplashStage reveal={reveal}>
          <RootBlurTarget>
            <Stack
              screenOptions={{
                headerShown: false,
                animation: 'fade',
                animationDuration: 380,
                contentStyle: { backgroundColor: colors.background },
              }}
            >
              <Stack.Screen name="(app)" />
              <Stack.Screen name="(auth)" />
            </Stack>
          </RootBlurTarget>
        </SplashStage>
      </SplashHoldProvider>
      {/* Por cima de tudo: desenha o logo, mergulha nele e revela a tela do app. Ao abrir, entra no lugar da
          splash nativa; depois de entrar, cobre a troca do login para a tela principal. */}
      {splash ? <AppSplash key={splash} mode={splash} reveal={reveal} onCovered={coverSplash} onDone={endSplash} /> : null}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    RubikDirt_400Regular,
  });
  if (!fontsLoaded) return null;
  return (
    // Raiz dos gestos (arrastar a folha da tela principal e o cartão rápido da planta)
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Teclado: o app ocupa a tela de ponta a ponta, e no Android o sistema não encolhe mais a tela quando o
          teclado abre. O provedor acompanha o teclado quadro a quadro (inclusive dentro dos modais) para as listas
          rolarem até o campo e as folhas subirem junto com ele. */}
      <KeyboardProvider>
        <SafeAreaProvider>
          <ThemeProvider>
            <AuthProvider>
              <RootNavigator />
            </AuthProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
