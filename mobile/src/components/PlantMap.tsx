import { Platform, StyleSheet, View } from 'react-native';
import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { mapStyleFor } from '@/lib/mapStyle';
import { interactiveProps } from './PlantLocationMap';
import { GlassSurface } from './glass';
import { radius, type Palette } from '@/theme/tokens';
import { useStyles, useColors } from '@/theme/ThemeProvider';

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
  const colors = useColors();
  const styles = useStyles(makeStyles);
  if (Platform.OS === 'web') return null;
  const editable = !!onChange;
  return (
    <GlassSurface radius={radius.lg} style={[styles.frame, { height }]}>
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        <Map
          {...interactiveProps}
          mapStyle={mapStyleFor(colors.scheme)}
          dragPan={editable}
          touchZoom={editable}
          doubleTapZoom={editable}
          doubleTapHoldZoom={editable}
          attribution={false}
          onPress={onChange ? (e) => onChange({ latitude: e.nativeEvent.lngLat[1], longitude: e.nativeEvent.lngLat[0] }) : undefined}
        >
          <Camera center={[longitude, latitude]} zoom={16} duration={300} />
          <Marker lngLat={[longitude, latitude]} anchor="center">
            <View style={styles.marker} />
          </Marker>
        </Map>
      </View>
    </GlassSurface>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  frame: { padding: 4 },
  clip: { margin: 4, borderRadius: radius.lg - 4, overflow: 'hidden' },
  marker: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.accentInk, borderWidth: 3, borderColor: colors.base },
});
