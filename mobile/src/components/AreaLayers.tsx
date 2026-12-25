import { useMemo } from 'react';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { areasGeoJSON, type Ring } from '@/lib/geo';
import { AREA_COLORS } from '@/lib/mapStyle';

export interface AreaShape {
  id: string;
  kind: 'nucleo' | 'plantio';
  name: string;
  area: Ring;
}

const COLOR = ['match', ['get', 'kind'], 'nucleo', AREA_COLORS.nucleo, AREA_COLORS.plantio];

/**
 * Áreas desenhadas no mapa: a do núcleo (verde) e as dos plantios (âmbar), com contorno tracejado e, de perto,
 * o nome. Vai dentro de um <Map> do MapLibre.
 */
export function AreaLayers({ areas, id = 'areas', faint = false }: { areas: AreaShape[]; id?: string; faint?: boolean }) {
  const data = useMemo(() => areasGeoJSON(areas), [areas]);
  return (
    <GeoJSONSource id={id} data={data}>
      <Layer
        id={`${id}-fill`}
        type="fill"
        paint={{ 'fill-color': COLOR as never, 'fill-opacity': (faint ? 0.06 : ['match', ['get', 'kind'], 'nucleo', 0.08, 0.2]) as never }}
      />
      <Layer
        id={`${id}-line`}
        type="line"
        paint={{
          'line-color': COLOR as never,
          'line-width': faint ? 1.5 : 2,
          'line-dasharray': [2, 1.5],
          'line-opacity': faint ? 0.7 : 0.95,
        }}
      />
      <Layer
        id={`${id}-label`}
        type="symbol"
        minzoom={11}
        layout={{ 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12 }}
        paint={{ 'text-color': COLOR as never, 'text-halo-color': 'rgba(0,0,0,0.8)', 'text-halo-width': 1.4 }}
      />
    </GeoJSONSource>
  );
}
