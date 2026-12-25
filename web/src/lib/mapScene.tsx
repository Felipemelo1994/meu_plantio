import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { FertilizationStatus } from './api';
import type { MapArea } from './geo';

/** Um marcador do mapa. `status` nulo = planta finalizada. */
export interface MapPin {
  id: string;
  latitude: number;
  longitude: number;
  status: FertilizationStatus | null;
  title: string;
  subtitle: string;
  photoUrl?: string | null;
}

/** O que o mapa de fundo mostra agora. Cada página descreve a sua cena. */
export interface MapScene {
  pins: MapPin[];
  /** Planta em destaque: cartão fixo sobre o marcador e zoom nela. */
  selectedId: string | null;
  /** Quando muda, o mapa reenquadra (trocar de núcleo, de filtro de status...). */
  fitKey: string;
  /** Núcleo em foco (null = todos). Usado pelas abas do topo. */
  nucleoId: string | null;
  /** Áreas desenhadas no mapa: núcleos e plantios. */
  areas: MapArea[];
  /** Estados (UFs) da região em foco: ganham o contorno tracejado animado. */
  outline: string[];
}

export interface SceneInput {
  /** `undefined` mantém o núcleo atual (ex.: planta ainda carregando). */
  nucleoId?: string | null;
  /** `null` mantém os marcadores anteriores enquanto a página carrega: o mapa não pisca. */
  pins: MapPin[] | null;
  selectedId?: string | null;
  fitKey: string;
  /** Áreas de núcleos e plantios; `undefined` mantém as anteriores. */
  areas?: MapArea[];
  /** UFs a contornar; `undefined` mantém o contorno atual (ex.: página ainda carregando). */
  outline?: string[];
}

export interface MapControls {
  focus: (id: string) => void;
  fit: () => void;
  highlight: (id: string | null) => void;
}

const SceneContext = createContext<MapScene | null>(null);
const ApiContext = createContext<{ setScene: (s: SceneInput) => void; controls: RefObject<MapControls | null> } | null>(null);

export function MapSceneProvider({ children }: { children: ReactNode }) {
  const [scene, setSceneState] = useState<MapScene | null>(null);
  const controls = useRef<MapControls | null>(null);

  const setScene = useCallback((input: SceneInput) => {
    setSceneState((prev) => {
      const loaded = input.pins !== null;
      return {
        nucleoId: input.nucleoId === undefined ? (prev?.nucleoId ?? null) : input.nucleoId,
        pins: input.pins ?? prev?.pins ?? [],
        selectedId: loaded ? (input.selectedId ?? null) : (prev?.selectedId ?? null),
        fitKey: loaded ? input.fitKey : (prev?.fitKey ?? ''),
        areas: input.areas ?? prev?.areas ?? [],
        outline: input.outline ?? prev?.outline ?? [],
      };
    });
  }, []);

  const api = useMemo(() => ({ setScene, controls }), [setScene]);
  return (
    <ApiContext.Provider value={api}>
      <SceneContext.Provider value={scene}>{children}</SceneContext.Provider>
    </ApiContext.Provider>
  );
}

export function useMapApi() {
  const ctx = useContext(ApiContext);
  if (!ctx) throw new Error('Use dentro de <MapSceneProvider>');
  return ctx;
}

export function useScene() {
  return useContext(SceneContext);
}

/** Página → mapa: publica a cena sempre que marcadores, destaque ou enquadramento mudarem. */
export function useMapScene(input: SceneInput) {
  const { setScene } = useMapApi();
  const latest = useRef(input);
  useEffect(() => {
    latest.current = input;
  });
  const signature = [
    input.nucleoId === undefined ? '~' : String(input.nucleoId),
    input.selectedId ?? '',
    input.fitKey,
    input.outline === undefined ? '~' : input.outline.join(','),
    input.areas === undefined ? '~' : input.areas.map((a) => `${a.id}:${a.name}:${a.area.length}:${a.area[0]?.join(',')}`).join('|'),
    input.pins === null
      ? '~'
      : input.pins.map((p) => [p.id, p.status, p.latitude, p.longitude, p.title, p.subtitle, p.photoUrl ?? ''].join(':')).join('|'),
  ].join('#');
  useEffect(() => {
    setScene(latest.current);
  }, [signature, setScene]);
}

/** UFs das regiões (sem repetir), para o contorno do mapa. */
export function regionUfs(regions: { ufs: string[] }[]) {
  return [...new Set(regions.flatMap((r) => r.ufs))];
}

/** Comandos para o mapa: centralizar numa planta, enquadrar todas, destacar ao passar o mouse na lista. */
export function useMapControls(): MapControls {
  const { controls } = useMapApi();
  return useMemo(
    () => ({
      focus: (id) => controls.current?.focus(id),
      fit: () => controls.current?.fit(),
      highlight: (id) => controls.current?.highlight(id),
    }),
    [controls],
  );
}
