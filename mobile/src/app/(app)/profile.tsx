import { UserDetail } from '@/components/UserDetail';
import { useAuth } from '@/lib/auth';

export default function ProfileScreen() {
  const { user } = useAuth();
  return user ? <UserDetail userId={user.id} self /> : null;
}
