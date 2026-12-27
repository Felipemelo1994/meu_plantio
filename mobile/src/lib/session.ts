import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * O que fica guardado da sessão no celular (SecureStore; `localStorage` quando roda na web):
 * - `meuplantio.token`: id do usuário logado (as regras locais leem o cargo e o núcleo no banco do celular);
 * - `meuplantio.jwt`: token da API, renovado a cada sincronização;
 * - `meuplantio.offline`: e-mail e hash da senha do último usuário que entrou, para entrar sem internet.
 */
const KEYS = { user: 'meuplantio.token', jwt: 'meuplantio.jwt', offline: 'meuplantio.offline' } as const;

const store = {
  get: (k: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k),
  set: (k: string, v: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v),
  del: (k: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(k)) : SecureStore.deleteItemAsync(k),
};

export interface OfflineCredential {
  userId: string;
  email: string;
  /** Hash local da senha (`sha256$sal$hash`), conferido no login sem internet. */
  hash: string;
}

export const session = {
  userId: () => store.get(KEYS.user),
  jwt: () => store.get(KEYS.jwt),
  save: async (userId: string, jwt: string) => {
    await store.set(KEYS.user, userId);
    await store.set(KEYS.jwt, jwt);
  },
  saveJwt: (jwt: string) => store.set(KEYS.jwt, jwt),
  /** Sai da conta: o login sem internet do último usuário continua valendo. */
  clear: async () => {
    await store.del(KEYS.user);
    await store.del(KEYS.jwt);
  },
  offline: async (): Promise<OfflineCredential | null> => {
    const raw = await store.get(KEYS.offline);
    try {
      return raw ? (JSON.parse(raw) as OfflineCredential) : null;
    } catch {
      return null;
    }
  },
  saveOffline: (c: OfflineCredential) => store.set(KEYS.offline, JSON.stringify(c)),
};
