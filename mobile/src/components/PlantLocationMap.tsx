import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import MapView, { Marker, PROVIDER_GOOGLE, type MapStyleElement } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { statusMeta } from './ui';
import type { Plant } from '@/lib/api';
import { brand, fonts } from '@/theme/tokens';

/** Estilo escuro esverdeado do Google Maps, no tom do app. */
export const DARK_GREEN_MAP: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#0d1a13' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8fb39a' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#08110c' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#25402f' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#0f2016' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#12271b' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#6f9a7c' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#14361f' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1c3325' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#0b160f' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#7a9c84' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#28513a' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#061a1f' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#3f6d73' }] },
];

/**
 * Mostra o mapa só com a tela em foco: some rápido quando a tela sai (o mapa pausado no Android fica preto)
 * e reaparece com um fade quando ela volta. Por trás fica o verde-escuro do mapa.
 */
function FocusFade({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  const opacity = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    opacity.value = withTiming(focused ? 1 : 0, { duration: focused ? 420 : 140 });
  }, [focused, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <View style={[StyleSheet.absoluteFill, styles.fallback]}>
      <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>
    </View>
  );
}

/** Mantém marcadores customizados atualizando só no começo (no Android, evita piscar e custo). */
function useTrackOnce(deps: string) {
  // Guarda para qual conjunto de marcadores o desenho já "assentou"; com marcadores novos, volta a acompanhar
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setSettled(deps), 1200);
    return () => clearTimeout(id);
  }, [deps]);
  return settled !== deps;
}

const baseProps = {
  style: StyleSheet.absoluteFill,
  provider: Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined,
  customMapStyle: DARK_GREEN_MAP,
  userInterfaceStyle: 'dark',
  scrollEnabled: false,
  zoomEnabled: false,
  rotateEnabled: false,
  pitchEnabled: false,
  toolbarEnabled: false,
  showsPointsOfInterests: false,
  showsCompass: false,
  pointerEvents: 'none',
  // Android: mapa como imagem (modo lite). O mapa normal é uma superfície GL que ignora opacidade e
  // deslocamento das animações de tela e aparece como um retângulo preto durante as transições.
  liteMode: Platform.OS === 'android',
} as const;

export interface MapPoint {
  id: string;
  latitude: number;
  longitude: number;
  color: string;
}

/** Plantas com coordenadas → pontos do mapa, na cor do status. */
export function plantPoints(plants: Plant[]): MapPoint[] {
  return plants
    .filter((p) => p.latitude != null && p.longitude != null)
    .map((p) => ({ id: p.id, latitude: p.latitude!, longitude: p.longitude!, color: statusMeta[p.fertilizationStatus].color }));
}

/**
 * Mapa de fundo com várias plantas (Home, lista): um ponto na cor do status de cada uma, com a região
 * ajustada para caber todas na parte de cima (acima do cartão).
 */
export function PlantsOverviewMap({ points }: { points: MapPoint[] }) {
  const key = points.map((p) => p.id + p.color).join(',');
  const track = useTrackOnce(key);
  const region = useMemo(() => {
    if (!points.length) return { latitude: -3.04, longitude: -60.02, latitudeDelta: 0.05, longitudeDelta: 0.05 };
    const lats = points.map((p) => p.latitude);
    const lngs = points.map((p) => p.longitude);
    const minLat = Math.min(...lats),
      maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs),
      maxLng = Math.max(...lngs);
    const latDelta = Math.max((maxLat - minLat) * 1.9, 0.012);
    const lngDelta = Math.max((maxLng - minLng) * 1.5, 0.012);
    // Centro abaixo do meio dos pontos: eles ficam na parte visível, acima do cartão
    return {
      latitude: (minLat + maxLat) / 2 - latDelta * 0.26,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: latDelta,
      longitudeDelta: lngDelta,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (Platform.OS === 'web') return <View style={[StyleSheet.absoluteFill, styles.fallback]} />;
  return (
    <FocusFade>
      <MapView {...baseProps} region={region}>
        {points.map((p) => (
          <Marker key={p.id} coordinate={p} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={track}>
            <View style={[styles.halo, { backgroundColor: p.color + '33' }]}>
              <View style={[styles.point, { backgroundColor: p.color }]}>
                <Ionicons name="leaf" size={9} color="#06110A" />
              </View>
            </View>
          </Marker>
        ))}
      </MapView>
    </FocusFade>
  );
}

/**
 * Mapa de fundo do detalhe da planta: escuro, sem gestos (é só "vitrine"), com um marcador em balão
 * mostrando onde a planta foi plantada.
 */
export function PlantLocationMap({
  latitude,
  longitude,
  label,
  offset = 0.0016,
}: {
  latitude: number;
  longitude: number;
  label: string;
  /** Quanto o centro fica abaixo do ponto (em graus), para o marcador aparecer acima do cartão. */
  offset?: number;
}) {
  const track = useTrackOnce(label);

  if (Platform.OS === 'web') return <View style={[StyleSheet.absoluteFill, styles.fallback]} />;

  return (
    <FocusFade>
      <MapView
        {...baseProps}
        // Centro um pouco abaixo do ponto, para o marcador ficar visível acima do cartão
        initialRegion={{ latitude: latitude - offset, longitude, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
      >
        <Marker coordinate={{ latitude, longitude }} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={track}>
          <View style={styles.pin}>
            <View style={styles.bubble}>
              <View style={styles.dot}>
                <Ionicons name="leaf" size={12} color="#fff" />
              </View>
              <Text style={styles.bubbleText} numberOfLines={1}>
                {label}
              </Text>
            </View>
            <View style={styles.tail} />
            <View style={styles.spot} />
          </View>
        </Marker>
      </MapView>
    </FocusFade>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: '#0d1a13' },
  halo: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  point: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#08140D' },
  pin: { alignItems: 'center' },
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
