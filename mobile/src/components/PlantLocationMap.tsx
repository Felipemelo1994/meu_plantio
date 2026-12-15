import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Camera, Map, Marker, type CameraRef, type LngLatBounds, type MapRef, type ViewPadding } from '@maplibre/maplibre-react-native';
import { GlassLayer } from './glass/GlassLayer';
import { Ionicons } from '@expo/vector-icons';
import { LeafStamp } from './LeafStamp';
import { statusMeta } from './ui';
import type { Plant } from '@/lib/api';
import { MAP_STYLE } from '@/lib/mapStyle';
import { brand, fonts } from '@/theme/tokens';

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
  mapStyle: MAP_STYLE,
  androidView: 'texture',
  touchRotate: false,
  touchPitch: false,
  compass: false,
  logo: false,
  attributionPosition: { bottom: 8, left: 8 },
} as const;

/** Controle do mapa para quem está de fora (zoom e câmera). */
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

/** Refs do mapa e da câmera e o controle montado sobre eles (as refs só são lidas quando um método é chamado). */
function useMapHandle() {
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const handle = useMemo<MapHandle>(
    () => ({
      zoomBy: async (delta) => {
        try {
          const z = await map.current?.getZoom();
          if (z != null) camera.current?.zoomTo(z + delta, { duration: 250 });
        } catch {
          /* mapa ainda não está pronto ou já saiu da tela */
        }
      },
      fit: (points, padding, animated = true) => {
        if (!points.length) return;
        camera.current?.fitBounds(boundsOf(points), { padding, duration: animated ? 500 : 0 });
      },
      centerOn: (c, padding) => {
        camera.current?.easeTo({ center: [c.longitude, c.latitude], padding, duration: 450 });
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
  /** Cantos da região do usuário: enquadrada quando não há plantas com local. */
  area?: Coords[];
}) {
  const key = points.map((p) => p.id + p.color).join(',');
  // Sem plantas com local, o mapa mostra a região do usuário
  const fitTarget: Coords[] = points.length ? points : (area ?? []);
  const show = useFocusMount();
  const { map, camera, handle } = useMapHandle();
  useImperativeHandle(mapRef, () => handle, [handle]);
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
    <View style={[StyleSheet.absoluteFill, styles.fallback]}>
      {show ? (
        <Map
          ref={map}
          {...interactiveProps}
          onPress={() => {
            if (!markerTap.current) setSelected(null);
          }}
          onRegionDidChange={(e) => setZoomedIn(e.nativeEvent.zoom >= LABEL_ZOOM)}
        >
          <Camera
            ref={camera}
            initialViewState={fitTarget.length ? { bounds: boundsOf(fitTarget), padding } : { center: FALLBACK_CENTER, zoom: 12 }}
          />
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
                  <Ionicons name="chevron-forward" size={14} color="#fff" />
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
  const show = useFocusMount();
  const { map, camera, handle } = useMapHandle();

  if (Platform.OS === 'web') return <View style={[StyleSheet.absoluteFill, styles.fallback]} />;

  return (
    <View style={[StyleSheet.absoluteFill, styles.fallback]}>
      {show ? (
        <Map ref={map} {...interactiveProps}>
          <Camera ref={camera} initialViewState={{ center: [longitude, latitude], zoom: 15, padding: { bottom: bottomInset } }} />
          <Marker lngLat={[longitude, latitude]} anchor="bottom">
            <View style={styles.pin}>
              <View style={styles.bubble}>
                <View style={styles.dot}>
                  <LeafStamp size={13} color="#fff" />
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
  return (
    <View style={[styles.zoom, { bottom }]}>
      <GlassLayer radius={22} fill={['rgba(10,22,15,0.86)', 'rgba(6,14,9,0.92)']} />
      <Pressable
        onPress={() => void handle.zoomBy(1)}
        accessibilityRole="button"
        accessibilityLabel="Aproximar"
        style={styles.zoomBtn}
        hitSlop={4}
      >
        <Ionicons name="add" size={22} color="#fff" />
      </Pressable>
      <View style={styles.zoomDivider} />
      <Pressable
        onPress={() => void handle.zoomBy(-1)}
        accessibilityRole="button"
        accessibilityLabel="Afastar"
        style={styles.zoomBtn}
        hitSlop={4}
      >
        <Ionicons name="remove" size={22} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: '#0d1a13' },
  zoom: { position: 'absolute', right: 16, width: 44, borderRadius: 22, alignItems: 'center', overflow: 'hidden' },
  zoomBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  zoomDivider: { width: 22, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.3)' },
  halo: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  // Planta aberta no cartão rápido: ponto maior com anel claro
  haloSelected: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' },
  point: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#08140D' },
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
    backgroundColor: 'rgba(8,20,13,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(120,230,160,0.45)',
    maxWidth: 200,
  },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: brand.accent, alignItems: 'center', justifyContent: 'center' },
  bubbleText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 12 },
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
    backgroundColor: brand.accentBright,
    borderWidth: 2,
    borderColor: '#08140D',
  },
});
