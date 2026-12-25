import { useSyncExternalStore } from 'react';
import Storage from 'expo-sqlite/kv-store';

/**
 * Como o mapa é desenhado, como no painel web: plano, foto de satélite (cores reais, vista de cima), com os prédios
 * em pé, com as faixas de altitude e a sombra do terreno, ou topográfico (foto de satélite com curvas de nível).
 * Fica guardado no aparelho.
 */
export type MapMode = '2d' | 'satelite' | '3d' | 'relevo' | 'topo';

export const MAP_MODES: MapMode[] = ['2d', 'satelite', '3d', 'relevo', 'topo'];

/** Inclinação da câmera em cada modo (a mesma da web). */
export const MODE_PITCH: Record<MapMode, number> = { '2d': 0, satelite: 0, '3d': 55, relevo: 55, topo: 45 };

/** Modos vistos de cima, sem inclinar (plano e satélite). */
export const isFlatMode = (mode: MapMode) => MODE_PITCH[mode] === 0;

const KEY = 'meuplantio.map.mode';

function load(): MapMode {
  try {
    const raw = Storage.getItemSync(KEY);
    return MAP_MODES.includes(raw as MapMode) ? (raw as MapMode) : '2d';
  } catch {
    return '2d';
  }
}

let current: MapMode | null = null;
const listeners = new Set<() => void>();
const get = () => (current ??= load());

export function setMapMode(mode: MapMode) {
  if (get() === mode) return;
  current = mode;
  try {
    Storage.setItemSync(KEY, mode);
  } catch {
    /* sem armazenamento: vale até fechar o app */
  }
  listeners.forEach((l) => l());
}

/** Modo atual do mapa (todos os mapas de exploração acompanham a mesma escolha). */
export function useMapMode() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    get,
  );
}
