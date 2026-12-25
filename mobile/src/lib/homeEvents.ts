import { useSyncExternalStore } from 'react';

/**
 * Painéis da tela principal: tudo abre num painel que sobe de baixo por cima do mapa, em vez de outra tela.
 * Os de baixo (ex.: Usuários → um usuário) ficam empilhados: voltar fecha o de cima e mostra o anterior.
 */
export type Panel =
  /** `peek`: abre na altura do meio, com o mapa à mostra (outra planta tocada no mapa com os detalhes abertos). */
  | { kind: 'detail'; id: string; peek?: boolean }
  | { kind: 'edit'; id: string }
  | { kind: 'add' }
  | { kind: 'scan' }
  | { kind: 'users' }
  | { kind: 'user'; id: string }
  | { kind: 'newUser' }
  | { kind: 'profile' }
  | { kind: 'settings' }
  | { kind: 'stats' }
  | { kind: 'regions' };

type Listener = () => void;
type PanelListener = (p: Panel) => void;
const panelListeners = new Set<PanelListener>();
/** Pedido feito antes de a tela principal existir (ex.: link direto para uma planta ao abrir o app). */
let pending: Panel | null = null;

/** Pedido vindo de fora da tela principal (ex.: barra de abas): abre o painel no lugar dos que estiverem abertos. */
export function openPanel(p: Panel) {
  if (panelListeners.size === 0) pending = p;
  panelListeners.forEach((fn) => fn(p));
}

export function onPanelRequest(fn: PanelListener) {
  panelListeners.add(fn);
  if (pending) {
    const p = pending;
    pending = null;
    fn(p);
  }
  return () => {
    panelListeners.delete(fn);
  };
}

/** Pequeno estado global com assinatura (para a barra de abas acompanhar a tela principal). */
function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    set(v: T) {
      if (value === v) return;
      value = v;
      listeners.forEach((fn) => fn());
    },
    use() {
      return useSyncExternalStore(
        (fn) => {
          listeners.add(fn);
          return () => {
            listeners.delete(fn);
          };
        },
        () => value,
      );
    },
  };
}

/* ---------- Barra de abas escondida (ex.: com um formulário aberto) ---------- */
const hiddenStore = store(false);
export const setTabBarHidden = hiddenStore.set;
export const useTabBarHidden = hiddenStore.use;

/* ---------- Aba acesa na barra quando o painel dela está aberto (Escanear, Usuários, Ajustes) ---------- */
const panelTabStore = store<string | null>(null);
export const setPanelTab = panelTabStore.set;
export const usePanelTab = panelTabStore.use;
