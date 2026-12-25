import { useCallback, useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from '@expo-google-fonts/poppins';
import { RubikDirt_400Regular } from '@expo-google-fonts/rubik-dirt';
import { RootBlurTarget } from '@/components/glass/BlurTargets';
import { LoginSplash, SplashHoldProvider } from '@/components/LoginSplash';
import { ForceScheme, ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { AuthProvider, useAuth } from '@/lib/auth';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { loading, user } = useAuth();
  const { colors, shownScheme } = useTheme();

  // Animação de boas-vindas: só quando alguém entra (sem sessão -> com sessão) com o app já aberto,
  // e não ao abrir o app com a sessão salva. Ajuste de estado durante a renderização, como o React recomenda.
  const [splash, setSplash] = useState(false);
  const [covered, setCovered] = useState(false);
  const [prev, setPrev] = useState({ loading, signedIn: !!user });
  if (prev.loading !== loading || prev.signedIn !== !!user) {
    if (!prev.loading && !loading && !prev.signedIn && user) {
      setSplash(true);
      setCovered(false);
    }
    setPrev({ loading, signedIn: !!user });
  }
  const coverSplash = useCallback(() => setCovered(true), []);
  const endSplash = useCallback(() => setSplash(false), []);

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  if (loading) return null;

  return (
    <>
      {/* Ícones escuros só no tema claro com alguém logado (as telas de entrada são sempre escuras) */}
      <StatusBar style={user && !splash && shownScheme === 'light' ? 'dark' : 'light'} />
      {/* Os layouts (app) e (auth) redirecionam conforme a sessão; a troca entre eles é um fade suave.
          Tudo fica dentro do alvo de desfoque da raiz, que o vidro dos modais desfoca por trás. */}
      <SplashHoldProvider value={splash && !covered}>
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
      </SplashHoldProvider>
      {/* Por cima de tudo: cobre a troca do login para a tela principal e some revelando-a */}
      {splash ? (
        <ForceScheme scheme="dark">
          <LoginSplash onCovered={coverSplash} onDone={endSplash} />
        </ForceScheme>
      ) : null}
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
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <RootNavigator />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
