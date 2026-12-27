import { useSyncExternalStore } from 'react';

/**
 * Contador que sobe quando chegam dados do servidor (sincronização): as telas que usam `useFocusQuery`
 * recarregam sozinhas, sem esperar voltar ao foco.
 */
let version = 0;
const listeners = new Set<() => void>();

export function bumpDataVersion() {
  version++;
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useDataVersion() {
  return useSyncExternalStore(subscribe, () => version);
}
