import { useCallback, useSyncExternalStore } from 'react';

/**
 * Como o mapa é desenhado: plano, foto de satélite em cores reais (vista de cima), com prédios em pé, com o
 * terreno e as faixas de altitude, ou topográfico (imagem de satélite com curvas de nível e terreno em 3D).
 */
export type MapMode = '2d' | 'satelite' | '3d' | 'relevo' | 'topo';

export interface MapSettings {
  mode: MapMode;
  /** Nomes de ruas, bairros e rios. */
  labels: boolean;
  /** Matas e parques com árvores desenhadas em vez de cor lisa. */
  trees: boolean;
}

const STORAGE_KEY = 'meuplantio.web.map';
const DEFAULTS: MapSettings = { mode: '2d', labels: true, trees: true };
const MODES: MapMode[] = ['2d', 'satelite', '3d', 'relevo', 'topo'];

function load(): MapSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<MapSettings>;
    return {
      mode: MODES.includes(raw.mode as MapMode) ? (raw.mode as MapMode) : DEFAULTS.mode,
      labels: typeof raw.labels === 'boolean' ? raw.labels : DEFAULTS.labels,
      trees: typeof raw.trees === 'boolean' ? raw.trees : DEFAULTS.trees,
    };
  } catch {
    return DEFAULTS;
  }
}

/* Guardado fora do React: o mapa e o painel de camadas leem o mesmo valor. */
let current = load();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function update(patch: Partial<MapSettings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* modo privado sem storage: vale só para esta aba */
  }
  listeners.forEach((l) => l());
}

export function useMapSettings() {
  const settings = useSyncExternalStore(subscribe, () => current);
  const set = useCallback((patch: Partial<MapSettings>) => update(patch), []);
  return [settings, set] as const;
}
