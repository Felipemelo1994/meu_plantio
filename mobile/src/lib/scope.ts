import { useSyncExternalStore } from 'react';
import Storage from 'expo-sqlite/kv-store';
import type { ScopeSel } from './api';

/**
 * O que os Coordenadores estão vendo na tela principal (mapa, resumo e estatísticas), como o seletor do painel web:
 * todas as regiões, uma região ou um núcleo. `null` é o núcleo do próprio usuário. Fica guardado por usuário.
 */
const keyOf = (userId: string) => `meuplantio.scope.${userId}`;

let userId: string | null = null;
let current: ScopeSel | null = null;
const listeners = new Set<() => void>();

function load(id: string): ScopeSel | null {
  try {
    const raw = Storage.getItemSync(keyOf(id));
    const v = raw ? (JSON.parse(raw) as ScopeSel) : null;
    return v && (v.kind === 'all' || ((v.kind === 'region' || v.kind === 'nucleo') && typeof v.id === 'string')) ? v : null;
  } catch {
    return null;
  }
}

function get(id: string | null) {
  if (id !== userId) {
    userId = id;
    current = id ? load(id) : null;
  }
  return current;
}

export function setScope(id: string, sel: ScopeSel | null) {
  get(id);
  current = sel;
  try {
    if (sel) Storage.setItemSync(keyOf(id), JSON.stringify(sel));
    else Storage.removeItemSync(keyOf(id));
  } catch {
    /* sem armazenamento: vale até fechar o app */
  }
  listeners.forEach((l) => l());
}

/** Escopo escolhido pelo usuário logado (`null` = o próprio núcleo). */
export function useScope(id: string | null | undefined) {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => get(id ?? null),
  );
}

/** Chave estável do escopo, para recarregar os dados quando ele muda. */
export const scopeKey = (sel: ScopeSel | null) => (sel ? (sel.kind === 'all' ? 'all' : `${sel.kind}:${sel.id}`) : 'own');
