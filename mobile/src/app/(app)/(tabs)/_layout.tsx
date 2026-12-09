import { SCREEN_EASING } from '@/lib/transitions';
import { Tabs } from 'expo-router/js-tabs';
import { AmbientBackground, GlassTabBar } from '@/components/glass';
import { TabBlurProvider, TabBlurTarget } from '@/components/glass/BlurTargets';

export default function TabsLayout() {
  return (
    // Fundo único atrás de todas as abas: na troca só o conteúdo se move, o brilho fica parado
    <AmbientBackground shared>
      <TabBlurProvider>
        <Tabs
          tabBar={(props) => <GlassTabBar {...props} />}
          // Cada tela vira um alvo de desfoque: a barra de vidro desfoca o conteúdo da aba ativa por trás dela
          screenLayout={({ route, children }) => <TabBlurTarget routeKey={route.key}>{children}</TabBlurTarget>}
          screenOptions={{
            headerShown: false,
            // Troca de aba: a tela desliza um pouco e esmaece (curva suave, sem "pulo")
            animation: 'shift',
            transitionSpec: { animation: 'timing', config: { duration: 320, easing: SCREEN_EASING } },
            sceneStyle: { backgroundColor: 'transparent' },
          }}
        >
          <Tabs.Screen name="index" options={{ title: 'Início' }} />
          <Tabs.Screen name="plants" options={{ title: 'Gerenciar Plantio' }} />
          <Tabs.Screen name="scan" options={{ title: 'Escanear QR Code' }} />
          <Tabs.Screen name="users" options={{ title: 'Gerenciar Usuários' }} />
          <Tabs.Screen name="settings" options={{ title: 'Preferências' }} />
        </Tabs>
      </TabBlurProvider>
    </AmbientBackground>
  );
}
