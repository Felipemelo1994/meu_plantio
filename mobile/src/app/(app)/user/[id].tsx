import { useLocalSearchParams } from 'expo-router';
import { UserDetail } from '@/components/UserDetail';

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <UserDetail userId={id} />;
}
