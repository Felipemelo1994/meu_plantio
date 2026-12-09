import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type MapPressEvent } from 'react-native-maps';
import { DARK_GREEN_MAP } from './PlantLocationMap';
import { GlassSurface } from './glass';
import { brand, radius } from '@/theme/tokens';

/** Mapa em moldura de vidro. Com `onChange`, um toque no mapa reposiciona o marcador. */
export function PlantMap({
  latitude,
  longitude,
  onChange,
  height = 180,
}: {
  latitude: number;
  longitude: number;
  onChange?: (coords: { latitude: number; longitude: number }) => void;
  height?: number;
}) {
  if (Platform.OS === 'web') return null;
  return (
    <GlassSurface radius={radius.lg} style={[styles.frame, { height }]}>
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        <MapView
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          customMapStyle={DARK_GREEN_MAP}
          userInterfaceStyle="dark"
          region={{ latitude, longitude, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
          scrollEnabled={!!onChange}
          zoomEnabled={!!onChange}
          onPress={onChange ? (e: MapPressEvent) => onChange(e.nativeEvent.coordinate) : undefined}
        >
          <Marker coordinate={{ latitude, longitude }} pinColor={brand.danger} />
        </MapView>
      </View>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  frame: { padding: 4 },
  clip: { margin: 4, borderRadius: radius.lg - 4, overflow: 'hidden' },
});
