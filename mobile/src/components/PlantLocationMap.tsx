import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Camera, Map, Marker, type CameraRef, type LngLatBounds, type MapRef, type ViewPadding } from '@maplibre/maplibre-react-native';
import { AreaLayers, type AreaShape } from './AreaLayers';
import { ContourLayers, RegionOutline, useMapModeProps } from './MapModeLayers';
import { FrostGlass } from './glass/FrostGlass';
import { AppIcon } from '@/components/AppIcon';
import { LeafStamp } from './LeafStamp';
import { statusMeta } from './ui';
import type { Plant } from '@/lib/api';
import type { ContourView } from '@/lib/contours';
import { mapStyleFor } from '@/lib/mapStyle';
import { brand, fonts, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

export interface Coords {
  latitude: number;
  longitude: number;
}

/**
 * Mapa navegável do app (MapLibre): arrastar e pinça, sem girar nem inclinar. Renderiza em textura no Android,
 * para acompanhar as animações das telas e respeitar cantos arredondados.
 */
export const interactiveProps = {
  style: StyleSheet.absoluteFill,
  androidView: 'texture',
  touchRotate: false,
  touchPitch: false,
  compass: false,
  logo: false,
  attributionPosition: { bottom: 8, left: 8 },
} as const;

/** Controle do mapa para quem está de fora (zoom e câmera). A inclinação segue o modo do mapa. */
export interface MapHandle {
  zoomBy: (delta: number) => Promise<void>;
  /** Enquadra os pontos deixando livres as bordas cobertas por outros elementos. */
  fit: (points: Coords[], padding: ViewPadding, animated?: boolean) => void;
  /** Centraliza um ponto na área livre (fora do `padding`). */
  centerOn: (c: Coords, padding?: ViewPadding) => void;
}

/** Retângulo que cobre os pontos, com uma folga mínima (um ponto só vira uma área de ~1 km). */
function boundsOf(points: Coords[]): LngLatBounds {
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const pad = 0.004;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

/**
 * Refs do mapa e da câmera e o controle montado sobre eles (as refs só são lidas quando um método é chamado).
 * `pitch` é a inclinação do modo do mapa: enquadrar e aproximar mantêm a câmera inclinada.
 */
function useMapHandle(pitch = 0) {
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const pitchRef = useRef(pitch);
  useEffect(() => {
    pitchRef.current = pitch;
  }, [pitch]);
  const tiltTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(tiltTimer.current), []);
  const handle = useMemo<MapHandle>(
    () => ({
      zoomBy: async (delta) => {
        try {
          const z = await map.current?.getZoom();
          if (z != null) camera.current?.zoomTo(z + delta, { duration: 250, pitch: pitchRef.current });
        } catch {
          /* mapa ainda não está pronto ou já saiu da tela */
        }
      },
      fit: (points, padding, animated = true) => {
        if (!points.length) return;
        // O MapLibre nativo erra o zoom ao enquadrar já inclinado (aproxima demais): enquadra plano e depois inclina
        const duration = animated ? 500 : 0;
        camera.current?.fitBounds(boundsOf(points), { padding, pitch: 0, duration });
        clearTimeout(tiltTimer.current);
        if (pitchRef.current > 0) {
          tiltTimer.current = setTimeout(
            () => void camera.current?.setStop({ pitch: pitchRef.current, padding, duration: 500, easing: 'ease' }),
            duration + 40,
          );
        }
      },
      centerOn: (c, padding) => {
        camera.current?.easeTo({ center: [c.longitude, c.latitude], padding, pitch: pitchRef.current, duration: 450 });
      },
    }),
    [],
  );
  return { map, camera, handle };
}

export interface MapPoint {
  id: string;
  latitude: number;
  longitude: number;
  color: string;
  /** Nome mostrado na etiqueta (mapa interativo). */
  label?: string;
}

/**
 * Monta o mapa só com a tela em foco e depois que a transição termina (o mapa é uma superfície nativa pesada).
 */
function useFocusMount(delay = 360) {
  const focused = useIsFocused();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setReady(focused), focused ? delay : 0);
    return () => clearTimeout(id);
  }, [focused, delay]);
  return focused && ready;
}

/** Sem plantas com local: começa em Manaus. */
const FALLBACK_CENTER: [number, number] = [-60.02, -3.04];

/** Plantas com coordenadas → pontos do mapa, na cor do status. */
export function plantPoints(plants: Plant[]): MapPoint[] {
  return plants
    .filter((p) => p.latitude != null && p.longitude != null)
    .map((p) => ({
      id: p.id,
      latitude: p.latitude!,
      longitude: p.longitude!,
      color: statusMeta[p.fertilizationStatus].color,
      label: p.species,
    }));
}

/** Nível de zoom a partir do qual todas as plantas mostram a etiqueta. */
const LABEL_ZOOM = 14.5;

/**
 * Mapa navegável das plantas (Home e Plantio): arrastar, pinça e botões de zoom. Tocar num ponto mostra a
 * etiqueta com o nome; tocar na etiqueta abre a planta. Com zoom bem próximo, todas as etiquetas aparecem.
 */
export function PlantsExploreMap({
  points,
  onOpen,
  controlsBottom = 60,
  padding,
  onSelect,
  selectedId,
  showControls = true,
  mapRef,
  area,
  shapes,
  regionUfs,
  onMapPress,
  onNavigate,
}: {
  points: MapPoint[];
  onOpen: (id: string) => void;
  /** Distância dos botões de zoom até a base do mapa. */
  controlsBottom?: number;
  /** Áreas cobertas por outros elementos (barra, título, cartão), para enquadrar as plantas fora delas. */
  padding: { top: number; right: number; bottom: number; left: number };
  /**
   * Seleção controlada de fora (ex.: cartão rápido da tela principal): tocar num ponto chama `onSelect(id)` e
   * tocar fora chama `onSelect(null)`; o ponto selecionado fica destacado, sem etiqueta.
   */
  onSelect?: (id: string | null) => void;
  selectedId?: string | null;
  /** Mostra os botões de zoom (a tela principal desenha os seus próprios). */
  showControls?: boolean;
  /** Controle do mapa para quem está de fora (zoom e câmera). */
  mapRef?: RefObject<MapHandle | null>;
  /** Cantos da área a mostrar quando não há plantas com local (núcleo ou região do usuário). */
  area?: Coords[];
  /** Áreas desenhadas: a do núcleo e as dos plantios. */
  shapes?: AreaShape[];
  /** Estados da região em foco: aparecem com o contorno tracejado. */
  regionUfs?: string[];
  /** Toque no mapa, fora das plantas. */
  onMapPress?: () => void;
  /**
   * Navegação pelo dedo: `true` quando o usuário começa a arrastar, girar ou dar zoom com a pinça;
   * `false` assim que nenhum dedo toca mais o mapa (movimentos da câmera feitos pelo app não contam).
   */
  onNavigate?: (active: boolean) => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  // Muda quando os pontos mudam, ou (sem pontos) quando a área a mostrar chega ou muda
  const key = points.length
    ? points.map((p) => p.id + p.color).join(',')
    : (area ?? []).map((c) => `${c.latitude.toFixed(5)},${c.longitude.toFixed(5)}`).join(';');
  // Sem plantas com local, o mapa mostra a região do usuário
  const fitTarget: Coords[] = points.length ? points : (area ?? []);
  const show = useFocusMount();
  // Modo do mapa (plano, 3D, relevo ou topográfico): estilo, inclinação e as curvas de nível
  const { mode, mapStyle, pitch, touchPitch } = useMapModeProps();
  const { map, camera, handle } = useMapHandle(pitch);
  useImperativeHandle(mapRef, () => handle, [handle]);
  const [view, setView] = useState<ContourView | null>(null);
  // Planta tocada: mostra a etiqueta em cima dela (tocar na etiqueta abre a planta)
  const [localSelected, setLocalSelected] = useState<string | null>(null);
  const controlled = !!onSelect;
  const selected = controlled ? (selectedId ?? null) : localSelected;
  const setSelected = (id: string | null) => (controlled ? onSelect(id) : setLocalSelected(id));
  // Com zoom bem próximo, todas as plantas mostram a etiqueta
  const [zoomedIn, setZoomedIn] = useState(false);
  const labeled = zoomedIn ? points : controlled ? [] : points.filter((p) => p.id === selected);
  // O toque num marcador também chega ao mapa: ignora o toque do mapa logo depois
  const markerTap = useRef(false);
  // Dedos no mapa e se o usuário está navegando com eles (arrastar, pinça, girar)
  const touching = useRef(false);
  const navigating = useRef(false);
  const setNavigating = (active: boolean) => {
    if (navigating.current === active) return;
    navigating.current = active;
    onNavigate?.(active);
  };
  const touchEnded = (e: GestureResponderEvent) => {
    if (e.nativeEvent.touches.length > 0) return;
    touching.current = false;
    setNavigating(false);
  };

  // Trocou de modo: a câmera inclina (ou volta a ficar plana) sem sair do lugar
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) {
      firstMode.current = false;
      return;
    }
    void camera.current?.setStop({ pitch, duration: 600, easing: 'ease' });
  }, [pitch, camera]);

  // Filtro mudou: reenquadra os pontos com animação
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    handle.fit(fitTarget, padding, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const tapMarker = (fn: () => void) => {
    markerTap.current = true;
    setTimeout(() => {
      markerTap.current = false;
    }, 400);
    fn();
  };

  if (Platform.OS === 'web') return <View style={[StyleSheet.absoluteFill, styles.fallback]} />;
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.fallback]}
      onTouchStart={() => {
        touching.current = true;
      }}
      onTouchEnd={touchEnded}
      onTouchCancel={touchEnded}
    >
      {show ? (
        <Map
          ref={map}
          {...interactiveProps}
          mapStyle={mapStyle}
          touchPitch={touchPitch}
          onPress={() => {
            if (markerTap.current) return;
            setSelected(null);
            onMapPress?.();
          }}
          onRegionWillChange={(e) => {
            // Só conta com o dedo ainda no mapa (um toque que interrompe uma animação do app não é navegação)
            if (e.nativeEvent.userInteraction && touching.current) setNavigating(true);
          }}
          // Abre plano (enquadrado) e inclina em seguida, no modo inclinado
          onDidFinishLoadingMap={() => {
            if (pitch > 0) void camera.current?.setStop({ pitch, padding, duration: 600, easing: 'ease' });
          }}
          onRegionDidChange={(e) => {
            const { zoom, bounds, center } = e.nativeEvent;
            setZoomedIn(zoom >= LABEL_ZOOM);
            setView({ zoom, bounds: [bounds[0], bounds[1], bounds[2], bounds[3]], center: [center[0], center[1]] });
            // Garantia: se o fim do toque não chegou (gesto cancelado), a câmera parada encerra a navegação
            if (!touching.current) setNavigating(false);
          }}
        >
          <Camera
            ref={camera}
            initialViewState={
              fitTarget.length ? { bounds: boundsOf(fitTarget), padding } : { center: FALLBACK_CENTER, zoom: 12 }
            }
          />
          <ContourLayers view={view} enabled={mode === 'topo'} />
          {regionUfs?.length ? <RegionOutline ufs={regionUfs} mode={mode} /> : null}
          {shapes?.length ? <AreaLayers areas={shapes} /> : null}
          {points.map((p) => {
            const isSel = p.id === selected && controlled;
            return (
              <Marker
                key={p.id}
                id={p.id}
                lngLat={[p.longitude, p.latitude]}
                anchor="center"
                onPress={() => tapMarker(() => setSelected(p.id))}
              >
                <View style={[styles.halo, { backgroundColor: p.color + '33' }, isSel && styles.haloSelected]} accessibilityLabel={p.label}>
                  <View style={[styles.point, { backgroundColor: p.color }, isSel && styles.pointSelected]}>
                    <LeafStamp size={isSel ? 16 : 10} color="#06110A" />
                  </View>
                </View>
              </Marker>
            );
          })}
          {labeled.map((p) => (
            <Marker
              key={`label-${p.id}`}
              id={`label-${p.id}`}
              lngLat={[p.longitude, p.latitude]}
              anchor="bottom"
              // Com seleção controlada (tela principal), a etiqueta abre o cartão rápido, como o ícone
              onPress={() => tapMarker(() => (controlled ? setSelected(p.id) : onOpen(p.id)))}
            >
              <View style={styles.label} accessibilityLabel={controlled ? (p.label ?? 'Planta') : `Abrir ${p.label ?? 'planta'}`}>
                <View style={styles.bubble}>
                  <View style={[styles.dot, { backgroundColor: p.color }]}>
                    <LeafStamp size={13} color="#06110A" />
                  </View>
                  <Text style={styles.bubbleText} numberOfLines={1}>
                    {p.label ?? 'Planta'}
                  </Text>
                  <AppIcon name="chevron-forward" size={14} color={colors.text} />
                </View>
                <View style={styles.tail} />
              </View>
            </Marker>
          ))}
        </Map>
      ) : null}

      {showControls ? <ZoomControls handle={handle} bottom={controlsBottom} /> : null}
    </View>
  );
}

/**
 * Mapa do detalhe da planta: navegável (arrastar, pinça e botões de zoom), com um marcador em balão
 * mostrando onde a planta foi plantada.
 */
export function PlantLocationMap({
  latitude,
  longitude,
  label,
  bottomInset = 160,
  controlsBottom = 60,
}: {
  latitude: number;
  longitude: number;
  label: string;
  /** Altura coberta embaixo (cartão), para o marcador aparecer acima dele. */
  bottomInset?: number;
  /** Distância dos botões de zoom até a base do mapa. */
  controlsBottom?: number;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const show = useFocusMount();
  const { map, camera, handle } = useMapHandle();

  if (Platform.OS === 'web') return <View style={[StyleSheet.absoluteFill, styles.fallback]} />;

  return (
    <View style={[StyleSheet.absoluteFill, styles.fallback]}>
      {show ? (
        <Map ref={map} {...interactiveProps} mapStyle={mapStyleFor(colors.scheme)}>
          <Camera ref={camera} initialViewState={{ center: [longitude, latitude], zoom: 15, padding: { bottom: bottomInset } }} />
          <Marker lngLat={[longitude, latitude]} anchor="bottom">
            <View style={styles.pin}>
              <View style={styles.bubble}>
                <View style={styles.dot}>
                  <LeafStamp size={13} color={colors.text} />
                </View>
                <Text style={styles.bubbleText} numberOfLines={1}>
                  {label}
                </Text>
              </View>
              <View style={styles.tail} />
              <View style={styles.spot} />
            </View>
          </Marker>
        </Map>
      ) : null}

      <ZoomControls handle={handle} bottom={controlsBottom} />
    </View>
  );
}

/** Botões de aproximar/afastar sobre o mapa. */
function ZoomControls({ handle, bottom }: { handle: MapHandle; bottom: number }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.zoom, { bottom }]}>
      <FrostGlass radius={22} />
      <Pressable
        onPress={() => void handle.zoomBy(1)}
        accessibilityRole="button"
        accessibilityLabel="Aproximar"
        style={styles.zoomBtn}
        hitSlop={4}
      >
        <AppIcon name="add" size={22} color={colors.text} />
      </Pressable>
      <View style={styles.zoomDivider} />
      <Pressable
        onPress={() => void handle.zoomBy(-1)}
        accessibilityRole="button"
        accessibilityLabel="Afastar"
        style={styles.zoomBtn}
        hitSlop={4}
      >
        <AppIcon name="remove" size={22} color={colors.text} />
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  fallback: { backgroundColor: colors.mapLand },
  zoom: { position: 'absolute', right: 16, width: 44, borderRadius: 22, alignItems: 'center', overflow: 'hidden' },
  zoomBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  zoomDivider: { width: 22, height: StyleSheet.hairlineWidth, backgroundColor: colors.ink(0.3) },
  halo: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  // Planta aberta no cartão rápido: ponto maior com anel claro
  haloSelected: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.ink(0.85) },
  point: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.base },
  pointSelected: { width: 30, height: 30, borderRadius: 15 },
  pin: { alignItems: 'center' },
  // Etiqueta acima do ponto: o espaço embaixo deixa a ponta logo acima do ícone da planta
  label: { alignItems: 'center', paddingBottom: 18 },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: 18,
    backgroundColor: colors.veil(0.92),
    borderWidth: 1,
    borderColor: 'rgba(120,230,160,0.45)',
    maxWidth: 200,
  },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: brand.accent, alignItems: 'center', justifyContent: 'center' },
  bubbleText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 12 },
  tail: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: 'rgba(120,230,160,0.6)',
  },
  spot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 2,
    backgroundColor: colors.accentInk,
    borderWidth: 2,
    borderColor: colors.base,
  },
});
