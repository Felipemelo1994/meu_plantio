import { Tabs } from 'expo-router/js-tabs';
import { GlassTabBar } from '@/components/glass';

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <GlassTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Início' }} />
      <Tabs.Screen name="plants" options={{ title: 'Gerenciar Plantio' }} />
      <Tabs.Screen name="scan" options={{ title: 'Escanear QR Code' }} />
      <Tabs.Screen name="users" options={{ title: 'Gerenciar Usuários' }} />
      <Tabs.Screen name="settings" options={{ title: 'Preferências' }} />
    </Tabs>
  );
}
