import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { Stack } from 'expo-router/js-stack';
import { useAuth } from '@/lib/auth';
import { pushOptions, riseOptions } from '@/lib/transitions';

export const unstable_settings = { anchor: '(tabs)' };

/*
 * Pilha em JavaScript (não a nativa): no Android, a pilha nativa apaga o conteúdo da tela que sai logo no
 * início da volta, o que aparecia como um clarão preto. Aqui as duas telas ficam desenhadas até o fim.
 * Telas internas deslizam da direita por cima da anterior; telas de criação sobem de baixo.
 */
export default function AppLayout() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/login" />;
  return (
    <View style={{ flex: 1, backgroundColor: '#050A07' }}>
      <Stack screenOptions={pushOptions}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="plant/new" options={riseOptions} />
        <Stack.Screen name="plant/[id]/index" />
        <Stack.Screen name="plant/[id]/edit" />
        <Stack.Screen name="user/new" options={riseOptions} />
        <Stack.Screen name="user/[id]" />
        <Stack.Screen name="profile" />
      </Stack>
    </View>
  );
}
