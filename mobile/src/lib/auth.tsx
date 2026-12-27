import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setAuthToken, setUnauthorizedHandler, type User } from './api';
import { useDataVersion } from './dataVersion';
import { getMeta } from './local/db';
import { setRemoteToken } from './remote';
import { session } from './session';
import { startSync, stopSync, syncNow } from './sync';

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

/**
 * Sessão do app. Entrar e criar conta passam pelo servidor (sem internet, só o último usuário deste celular entra;
 * ver local/service.ts). Com a sessão aberta, o sincronizador (sync.ts) envia e busca os dados.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const version = useDataVersion();
  const signedIn = !!user;

  const signOut = useCallback(async () => {
    stopSync();
    await api.logout();
    setAuthToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      try {
        const id = await session.userId();
        if (id) {
          setAuthToken(id);
          setRemoteToken((await session.jwt()) || null);
          setUser(await api.me());
          startSync();
        }
      } catch {
        await signOut();
      } finally {
        setLoading(false);
      }
    })();
  }, [signOut]);

  // A sincronização trouxe dados novos: o cargo ou o núcleo de quem está logado podem ter mudado
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    api.me().then(
      (u) => alive && setUser(u),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [version, signedIn]);

  const begin = useCallback(async ({ token, user: u }: { token: string; user: User }) => {
    setAuthToken(token);
    setRemoteToken((await session.jwt()) || null);
    // Primeira vez neste celular: espera os dados chegarem antes de abrir o app (erros ficam na tela de sincronização)
    if (!(await getMeta('cursor'))) await syncNow().catch(() => {});
    setUser(u);
    startSync();
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      isCoordinator: user?.role === 'COORDENADOR_GERAL' || user?.role === 'COORDENADOR_REGIONAL',
      isGeneral: user?.role === 'COORDENADOR_GERAL',
      signIn: async (email, password) => begin(await api.login(email, password)),
      signUp: async (body) => begin(await api.register(body)),
      signOut,
      refresh: async () => setUser(await api.me()),
    }),
    [user, loading, begin, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  return ctx;
}
