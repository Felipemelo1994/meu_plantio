import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { api, setAuthToken, setUnauthorizedHandler, type User } from './api';

const TOKEN_KEY = 'meuplantio.token';

// SecureStore não existe na web; usa localStorage nesse caso.
const storage = {
  get: (k: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v),
  del: (k: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(k)) : SecureStore.deleteItemAsync(k)),
};

interface AuthValue {
  user: User | null;
  loading: boolean;
  /** Coordenador Geral ou Regional. */
  isCoordinator: boolean;
  /** Coordenador Geral: cria regiões e gerencia todas. */
  isGeneral: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (body: Parameters<typeof api.register>[0]) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const applyUser = useCallback((u: User | null) => setUser(u), []);

  const signOut = useCallback(async () => {
    setAuthToken(null);
    await storage.del(TOKEN_KEY);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      try {
        const token = await storage.get(TOKEN_KEY);
        if (token) {
          setAuthToken(token);
          applyUser(await api.me());
        }
      } catch {
        await signOut();
      } finally {
        setLoading(false);
      }
    })();
  }, [applyUser, signOut]);

  const persist = useCallback(
    async ({ token, user: u }: { token: string; user: User }) => {
      setAuthToken(token);
      await storage.set(TOKEN_KEY, token);
      applyUser(u);
    },
    [applyUser],
  );

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      isCoordinator: user?.role === 'COORDENADOR_GERAL' || user?.role === 'COORDENADOR_REGIONAL',
      isGeneral: user?.role === 'COORDENADOR_GERAL',
      signIn: async (email, password) => persist(await api.login(email, password)),
      signUp: async (body) => persist(await api.register(body)),
      signOut,
      refresh: async () => applyUser(await api.me()),
    }),
    [user, loading, persist, signOut, applyUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  return ctx;
}
