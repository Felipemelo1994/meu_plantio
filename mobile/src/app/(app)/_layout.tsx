import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { Stack } from 'expo-router/js-stack';
import { useAuth } from '@/lib/auth';
import { pushOptions } from '@/lib/transitions';
import { useColors } from '@/theme/ThemeProvider';

export const unstable_settings = { anchor: '(tabs)' };

/*
 * Pilha em JavaScript (não a nativa): no Android, a pilha nativa apaga o conteúdo da tela que sai logo no
 * início da volta, o que aparecia como um clarão preto. Aqui as duas telas ficam desenhadas até o fim.
 * Quase tudo abre em painéis no Início (ver `lib/homeEvents`); aqui fica só o link direto para uma planta.
 */
export default function AppLayout() {
  const colors = useColors();
  const { user } = useAuth();
  if (!user) return <Redirect href="/login" />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.sheet[3] }}>
      <Stack screenOptions={pushOptions}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="plant/[id]/index" />
      </Stack>
    </View>
  );
}
