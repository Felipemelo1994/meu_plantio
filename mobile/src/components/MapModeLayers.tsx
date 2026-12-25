import { useMemo } from 'react';
import { GeoJSONSource, Layer, type SymbolLayerSpecification } from '@maplibre/maplibre-react-native';
import { statesOutline } from '@/lib/brStates';
import { useContours, type ContourView } from '@/lib/contours';
import { isFlatMode, MODE_PITCH, useMapMode, type MapMode } from '@/lib/mapSettings';
import { buildMapStyle, LABELS_BEFORE, REGION_COLOR, TOPO, type MapScheme } from '@/lib/mapStyle';
import { useColors } from '@/theme/ThemeProvider';

/** Um estilo pronto por modo e tema: trocar de modo ou de tema não monta o estilo de novo. */
const styles = new Map<string, ReturnType<typeof buildMapStyle>>();
const styleOf = (mode: MapMode, scheme: MapScheme) => {
  const key = `${mode}|${scheme}`;
  let s = styles.get(key);
  if (!s) styles.set(key, (s = buildMapStyle(mode, scheme)));
  return s;
};

/** Estilo, inclinação e gestos do mapa no modo escolhido (inclinar com dois dedos só nos modos inclinados). */
export function useMapModeProps() {
  const mode = useMapMode();
  const { scheme } = useColors();
  return { mode, mapStyle: styleOf(mode, scheme), pitch: MODE_PITCH[mode], touchPitch: !isFlatMode(mode) };
}

type SymbolLayout = NonNullable<SymbolLayerSpecification['layout']>;

const byZoom = (stops: [number, number][]) => ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as never;

/** Curvas de nível do modo topográfico (finas a cada intervalo, mais grossas nas mestras, com a altitude escrita). */
export function ContourLayers({ view, enabled }: { view: ContourView | null; enabled: boolean }) {
  const data = useContours(view, enabled);
  if (!enabled) return null;
  const text: SymbolLayout = {
    'symbol-placement': 'line',
    'text-field': ['concat', ['to-string', ['get', 'ele']], ' m'],
    'text-font': ['Noto Sans Regular'],
    'text-size': 11,
    'text-letter-spacing': 0.04,
    'text-max-angle': 25,
    'text-padding': 6,
  };
  const textPaint = { 'text-color': TOPO.contourLabel, 'text-halo-color': TOPO.contourHalo, 'text-halo-width': 1.3 };
  return (
    <GeoJSONSource id="contours" data={data}>
      <Layer
        id="contour-minor"
        type="line"
        beforeId={LABELS_BEFORE}
        filter={['!', ['get', 'major']]}
        layout={{ 'line-join': 'round' }}
        paint={{ 'line-color': TOPO.contour, 'line-width': byZoom([[10, 0.7], [16, 1.3]]) }}
      />
      <Layer
        id="contour-major"
        type="line"
        beforeId={LABELS_BEFORE}
        filter={['get', 'major']}
        layout={{ 'line-join': 'round' }}
        paint={{ 'line-color': TOPO.contourMajor, 'line-width': byZoom([[10, 1.1], [16, 2.1]]) }}
      />
      <Layer
        id="contour-label-major"
        type="symbol"
        beforeId={LABELS_BEFORE}
        filter={['get', 'major']}
        layout={{ ...text, 'symbol-spacing': 260 }}
        paint={textPaint}
      />
      <Layer
        id="contour-label-minor"
        type="symbol"
        beforeId={LABELS_BEFORE}
        minzoom={15}
        filter={['!', ['get', 'major']]}
        layout={{ ...text, 'symbol-spacing': 360 }}
        paint={{ ...textPaint, 'text-opacity': 0.85 }}
      />
    </GeoJSONSource>
  );
}

/**
 * Contorno tracejado dos estados da região em foco (o mesmo tracejado verde da web). Fica abaixo dos nomes do mapa;
 * em estilos sem nomes (satélite puro), passe `onTop` para ele entrar por cima do que já existe.
 */
export function RegionOutline({ ufs, mode, onTop = false }: { ufs: string[]; mode: MapMode; onTop?: boolean }) {
  const key = ufs.join(',');
  const data = useMemo(() => statesOutline(key ? key.split(',') : []), [key]);
  if (!key) return null;
  // O nativo não aceita tirar o `beforeId` de uma camada que já existe: cada caso usa uma camada própria
  const id = onTop ? 'region-outline-top' : 'region-outline';
  return (
    <GeoJSONSource key={id} id={id} data={data}>
      <Layer
        id={id}
        type="line"
        {...(onTop ? {} : { beforeId: LABELS_BEFORE })}
        layout={{ 'line-join': 'round', 'line-cap': 'round' }}
        paint={{
          // Sobre as fotos (topográfico e satélite), o verde mais claro
          'line-color': mode === 'topo' || mode === 'satelite' ? REGION_COLOR.topo : REGION_COLOR.map,
          'line-width': byZoom([[3, 1.4], [8, 2], [12, 2.6]]),
          'line-dasharray': [2, 2],
          'line-opacity': 0.9,
        }}
      />
    </GeoJSONSource>
  );
}
