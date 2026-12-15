import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getAuthToken, setAuthToken, setUnauthorizedHandler, type User } from './api';
import { clearQueryCache } from './useQuery';

interface AuthValue {
  user: User | null;
  loading: boolean;
  /** Coordenador Geral ou Regional (vê mais de um núcleo). */
  isCoordinator: boolean;
  /** Coordenador Geral: cria regiões e vê todas. */
  isGeneral: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(() => getAuthToken() !== null);

  const signOut = useCallback(() => {
    setAuthToken(null);
    clearQueryCache();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
    if (!getAuthToken()) return;
    let cancelled = false;
    api
      .me()
      .then((u) => !cancelled && setUser(u))
      .catch(() => !cancelled && signOut())
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      setUnauthorizedHandler(null);
    };
  }, [signOut]);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      isCoordinator: user?.role === 'COORDENADOR_GERAL' || user?.role === 'COORDENADOR_REGIONAL',
      isGeneral: user?.role === 'COORDENADOR_GERAL',
      signIn: async (email, password) => {
        const { token, user: u } = await api.login(email, password);
        setAuthToken(token);
        setUser(u);
      },
      signOut,
    }),
    [user, loading, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  return ctx;
}
