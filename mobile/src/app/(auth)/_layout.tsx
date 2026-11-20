import { Redirect, Stack } from 'expo-router';
import { useAuth } from '@/lib/auth';

export const unstable_settings = { initialRouteName: 'login' };

export default function AuthLayout() {
  const { user } = useAuth();
  if (user) return <Redirect href="/" />;
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
    </Stack>
  );
}
