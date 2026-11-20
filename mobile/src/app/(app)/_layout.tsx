import { Redirect, Stack } from 'expo-router';
import { useAuth } from '@/lib/auth';

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function AppLayout() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/login" />;
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="plant/new" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="plant/[id]/index" />
      <Stack.Screen name="plant/[id]/edit" />
      <Stack.Screen name="user/new" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="user/[id]" />
      <Stack.Screen name="profile" />
    </Stack>
  );
}
