import { useEffect, useRef, useState } from 'react';
import { Map as MapLibre, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { buildMapStyle, patternForId } from '../../lib/mapStyle';
import { useTheme } from '../../lib/theme';

setWorkerUrl(workerUrl);

export interface InsetProjection {
  /** Posição em pixels dentro do SVG do gráfico. */
  project: (lon: number, lat: number) => [number, number];
  kmPerPx: number;
}

/**
 * Mapa de fundo do zoom do gráfico do Amazonas: o mesmo estilo do mapa principal (bairros, ruas, rios e matas),
 * parado e sem interação, enquadrado em `bounds`. Avisa a projeção para as áreas e os pontos ficarem no lugar certo.
 */
export function InsetBaseMap({
  rect,
  bounds,
  onProjection,
}: {
  rect: { x: number; y: number; w: number; h: number };
  bounds: [[number, number], [number, number]];
  onProjection: (p: InsetProjection | null) => void;
}) {
  const { mode: theme } = useTheme();
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const cb = useRef(onProjection);
  const rectRef = useRef(rect);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    cb.current = onProjection;
    rectRef.current = rect;
  });

  const emit = () => {
    const map = mapRef.current;
    if (!map) return;
    const r = rectRef.current;
    const lat = map.getCenter().lat;
    const metersPerPx = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * Math.pow(2, map.getZoom()));
    cb.current({
      project: (lon, la) => {
        const p = map.project([lon, la]);
        return [p.x + r.x, p.y + r.y];
      },
      kmPerPx: metersPerPx / 1000,
    });
  };

  // Cria o mapa uma vez por tema
  useEffect(() => {
    let map: MapLibre;
    try {
      map = new MapLibre({
        container: elRef.current!,
        style: buildMapStyle(theme, { mode: '2d', labels: true, trees: true }),
        bounds,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
      });
    } catch {
      // Sem WebGL: fica o fundo liso
      return;
    }
    mapRef.current = map;
    map.setMissingStyleImageResolver((id) => {
      if (map.hasImage(id)) return;
      const image = patternForId(id);
      if (image) map.addImage(id, image, { pixelRatio: 2 });
    });
    map.on('load', () => {
      // O zoom do gráfico fica um pouco mais longe que o do mapa principal: mostra os bairros mesmo assim
      if (map.getLayer('label-neighbourhood')) map.setLayerZoomRange('label-neighbourhood', 9, 24);
      setReady(true);
      emit();
    });
    map.on('moveend', emit);
    map.on('resize', emit);
    return () => {
      cb.current(null);
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  // Novo tamanho ou novo enquadramento
  const key = `${rect.x},${rect.y},${rect.w},${rect.h}|${bounds.flat().join(',')}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.resize();
    map.fitBounds(bounds, { padding: 0, duration: 0 });
    emit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div
      ref={elRef}
      className={`am-basemap${ready ? ' is-ready' : ''}`}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      aria-hidden="true"
    />
  );
}
