import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Map as MapLibre,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type MapLayerMouseEvent,
  type MapLayerTouchEvent,
  type MapMouseEvent,
  type MapTouchEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import type { Feature, FeatureCollection } from 'geojson';
import { Check, Fit, Locate, MapIcon, Minus, Plus, Satellite, Undo } from '../lib/icons';
import { statesOutline } from '../lib/brStates';
import { areasGeoJSON, ringsBounds, selfIntersects, type Ring } from '../lib/geo';
import { buildMapStyle, MAP_SOURCES, mapPalette, patternForId } from '../lib/mapStyle';
import { useTheme, type ThemeMode } from '../lib/theme';

/** Área sendo editada no formulário do núcleo: a do núcleo ou a de um plantio. `closed` = desenho terminado. */
export interface DraftArea {
  /** Chave local (o id do plantio salvo, "nucleo" ou uma nova). */
  key: string;
  id?: string;
  kind: 'nucleo' | 'plantio';
  name: string;
  polygon: Ring;
  closed: boolean;
  /** Plantas ativas do plantio já salvo (vem da API). */
  activePlants?: number;
}

/** Outras áreas mostradas de leve, só como referência (os outros núcleos da região). */
export interface AreaContext {
  id: string;
  kind: 'nucleo' | 'plantio';
  name: string;
  area: Ring;
}

/** As cores do mapa principal: núcleo verde e plantio âmbar (e versões claras sobre a foto de satélite). */
const COLORS = {
  map: { nucleo: '#23A763', plantio: '#F5B83D' },
  satellite: { nucleo: '#4BE38F', plantio: '#FFD27A' },
};
type Colors = (typeof COLORS)['map'];

const AREAS = 'editor-areas';
/** Contorno tracejado dos estados da região escolhida (o mesmo do mapa principal). */
const REGION = 'editor-region';
const CONTEXT = 'editor-context';
const HANDLES = 'editor-handles';
const SATELLITE = 'editor-satellite';
const VERTEX = 'editor-vertex';
const MID = 'editor-mid';
const INVALID = '#ff5a5a';
/** Distância (px) abaixo da qual um clique repete o último ponto e é ignorado. */
const SAME_POINT_PX = 8;
const HANDLE_LAYERS = [VERTEX, MID];
const PICK_LAYERS = [`${AREAS}-plantio-fill`, `${AREAS}-nucleo-fill`];

const empty = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] });
const toneOf = (c: Colors): ExpressionSpecification => ['match', ['get', 'kind'], 'nucleo', c.nucleo, c.plantio];
/** ~1 cm de precisão é suficiente e deixa o JSON menor. */
const round = (n: number) => Math.round(n * 1e7) / 1e7;

/** Região tracejada, áreas (núcleo tracejado, plantios cheios), referências de leve e as alças do desenho. */
function editorLayers(c: Colors, regionColor: string): { below: LayerSpecification[]; above: LayerSpecification[] } {
  const tone = toneOf(c);
  const active: ExpressionSpecification = ['boolean', ['get', 'active'], false];
  const closer: ExpressionSpecification = ['boolean', ['get', 'closer'], false];
  const kind = (k: string): ExpressionSpecification => ['==', ['get', 'kind'], k];
  const below: LayerSpecification[] = [
    {
      id: `${REGION}-line`,
      type: 'line',
      source: REGION,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': regionColor,
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 3, 1.6, 10, 2.4],
        'line-dasharray': [2, 2],
        'line-opacity': 0.9,
      },
    },
    { id: `${CONTEXT}-fill`, type: 'fill', source: CONTEXT, paint: { 'fill-color': tone, 'fill-opacity': 0.06 } },
    {
      id: `${CONTEXT}-line`,
      type: 'line',
      source: CONTEXT,
      paint: { 'line-color': tone, 'line-width': 1.4, 'line-opacity': 0.6, 'line-dasharray': [2, 2] },
    },
    {
      id: `${AREAS}-nucleo-fill`,
      type: 'fill',
      source: AREAS,
      filter: kind('nucleo'),
      paint: { 'fill-color': c.nucleo, 'fill-opacity': ['case', active, 0.16, 0.08] },
    },
    {
      id: `${AREAS}-plantio-fill`,
      type: 'fill',
      source: AREAS,
      filter: kind('plantio'),
      paint: { 'fill-color': c.plantio, 'fill-opacity': ['case', active, 0.42, 0.28] },
    },
    {
      id: `${AREAS}-nucleo-line`,
      type: 'line',
      source: AREAS,
      filter: kind('nucleo'),
      layout: { 'line-join': 'round' },
      paint: { 'line-color': c.nucleo, 'line-width': ['case', active, 3.2, 2.4], 'line-dasharray': [2.4, 1.4] },
    },
    {
      id: `${AREAS}-plantio-line`,
      type: 'line',
      source: AREAS,
      filter: kind('plantio'),
      layout: { 'line-join': 'round' },
      paint: { 'line-color': c.plantio, 'line-width': ['case', active, 3, 2.2] },
    },
  ];
  const label = (source: string, opacity: number, filter?: ExpressionSpecification): LayerSpecification => ({
    id: `${source}-label`,
    type: 'symbol',
    source,
    ...(filter ? { filter } : {}),
    minzoom: 12,
    layout: { 'text-field': ['get', 'name'], 'text-size': 12, 'text-font': [`${MAP_SOURCES.font} Bold`], 'text-max-width': 8 },
    paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.75)', 'text-halo-width': 1.4, 'text-opacity': opacity },
  });
  const above: LayerSpecification[] = [
    label(CONTEXT, 0.7),
    // Só os plantios levam nome: a área do núcleo é o contorno tracejado em volta (e o nome dela cobriria o do plantio)
    label(AREAS, 1, kind('plantio')),
    {
      id: 'editor-invalid',
      type: 'line',
      source: AREAS,
      filter: ['boolean', ['get', 'invalid'], false],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': INVALID, 'line-width': 3, 'line-dasharray': [1.2, 1.2] },
    },
    {
      id: 'editor-path',
      type: 'line',
      source: HANDLES,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': tone, 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
    },
    {
      id: MID,
      type: 'circle',
      source: HANDLES,
      filter: ['==', ['get', 'role'], 'mid'],
      paint: {
        'circle-radius': 5,
        'circle-color': tone,
        'circle-opacity': 0.6,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
        'circle-stroke-opacity': 0.9,
      },
    },
    {
      id: VERTEX,
      type: 'circle',
      source: HANDLES,
      filter: ['==', ['get', 'role'], 'vertex'],
      paint: {
        'circle-radius': ['case', closer, 9, 6.5],
        'circle-color': '#ffffff',
        'circle-stroke-color': tone,
        'circle-stroke-width': ['case', closer, 4, 3],
      },
    },
  ];
  return { below, above };
}

/**
 * O mapa ilustrado em 2D com a foto de satélite (desligada) logo abaixo das áreas; as áreas ficam abaixo dos
 * nomes do mapa, e os nomes das áreas e as alças do desenho por cima de tudo.
 */
function editorStyle(theme: ThemeMode): StyleSpecification {
  const base = buildMapStyle(theme, { mode: '2d', labels: true, trees: false });
  const { below, above } = editorLayers(COLORS.map, mapPalette(theme).region);
  const layers = [...base.layers];
  const firstLabel = layers.findIndex((l) => l.type === 'symbol');
  layers.splice(firstLabel < 0 ? layers.length : firstLabel, 0, { id: SATELLITE, type: 'raster', source: SATELLITE, layout: { visibility: 'none' } }, ...below);
  layers.push(...above);
  return {
    ...base,
    name: `meu-plantio-editor-${theme}`,
    sources: {
      ...base.sources,
      [SATELLITE]: { type: 'raster', tiles: [MAP_SOURCES.satellite], tileSize: 256, maxzoom: 18, attribution: MAP_SOURCES.satelliteAttribution },
      [REGION]: { type: 'geojson', data: empty() },
      [AREAS]: { type: 'geojson', data: empty() },
      [CONTEXT]: { type: 'geojson', data: empty() },
      [HANDLES]: { type: 'geojson', data: empty() },
    },
    layers,
  };
}

/** Sobre a foto de satélite as cores mais claras aparecem melhor. */
function paintColors(map: MapLibre, c: Colors, regionColor: string) {
  const tone = toneOf(c);
  map.setPaintProperty(`${REGION}-line`, 'line-color', regionColor);
  map.setPaintProperty(`${AREAS}-nucleo-fill`, 'fill-color', c.nucleo);
  map.setPaintProperty(`${AREAS}-plantio-fill`, 'fill-color', c.plantio);
  map.setPaintProperty(`${AREAS}-nucleo-line`, 'line-color', c.nucleo);
  map.setPaintProperty(`${AREAS}-plantio-line`, 'line-color', c.plantio);
  map.setPaintProperty(`${CONTEXT}-fill`, 'fill-color', tone);
  map.setPaintProperty(`${CONTEXT}-line`, 'line-color', tone);
  map.setPaintProperty('editor-path', 'line-color', tone);
  map.setPaintProperty(MID, 'circle-color', tone);
  map.setPaintProperty(VERTEX, 'circle-stroke-color', tone);
}

interface AreaEditorProps {
  areas: DraftArea[];
  /** Área em edição (desenhando ou ajustando os pontos). */
  activeKey: string | null;
  onChange: (key: string, next: { polygon: Ring; closed: boolean }) => void;
  /** Clicar numa área no mapa escolhe ela para editar. */
  onSelect: (key: string) => void;
  /** Referências de leve: as áreas dos outros núcleos da região. */
  context: AreaContext[];
  /** Estados (UFs) da região escolhida: ficam com o contorno tracejado. */
  regionUfs: string[];
  /** Os estados da região escolhida: o mapa abre nela inteira quando ainda não há nada desenhado. */
  fallbackBounds: [number, number, number, number] | null;
  /** Quando muda (trocar a região no formulário), o mapa vai até a região inteira. */
  fitKey: string;
}

type Drag = { key: string; at: number; moved: boolean; x: number; y: number };

/**
 * Mapa para desenhar a área do núcleo e os plantios dele: cada clique marca um canto; clicar no primeiro ponto
 * (ou dois cliques, ou "Concluir") fecha a área. Depois, arrastar os pontos ajusta; arrastar o ponto do meio de
 * um lado cria um canto novo; dois cliques (ou botão direito) num ponto o removem.
 */
export function AreaEditor({ areas, activeKey, onChange, onSelect, context, regionUfs, fallbackBounds, fitKey }: AreaEditorProps) {
  const { mode: theme } = useTheme();
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const propsRef = useRef({ areas, activeKey, onChange, onSelect, context, regionUfs, fallbackBounds });
  /** Contorno durante o arraste (o formulário só recebe ao soltar). */
  const liveRef = useRef<{ key: string; ring: Ring } | null>(null);
  const cursorRef = useRef<[number, number] | null>(null);
  const historyRef = useRef<{ key: string; polygon: Ring; closed: boolean }[]>([]);
  const drawRef = useRef<() => void>(() => {});
  const [satellite, setSatellite] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    propsRef.current = { areas, activeKey, onChange, onSelect, context, regionUfs, fallbackBounds };
  });

  const activeArea = () => propsRef.current.areas.find((a) => a.key === propsRef.current.activeKey);

  /** Grava a mudança no formulário, guardando o estado anterior para "Desfazer". */
  const commit = (key: string, next: { polygon: Ring; closed: boolean }) => {
    const before = propsRef.current.areas.find((a) => a.key === key);
    if (!before) return;
    historyRef.current.push({ key, polygon: before.polygon, closed: before.closed });
    if (historyRef.current.length > 200) historyRef.current.shift();
    setCanUndo(true);
    propsRef.current.onChange(key, next);
  };

  const undo = () => {
    const last = historyRef.current.pop();
    setCanUndo(historyRef.current.length > 0);
    if (!last) return;
    if (propsRef.current.activeKey !== last.key) propsRef.current.onSelect(last.key);
    propsRef.current.onChange(last.key, { polygon: last.polygon, closed: last.closed });
  };

  const close = () => {
    const a = activeArea();
    if (!a || a.closed || a.polygon.length < 3) return false;
    commit(a.key, { polygon: a.polygon, closed: true });
    return true;
  };

  const removeLastPoint = () => {
    const a = activeArea();
    if (!a || a.closed || !a.polygon.length) return false;
    commit(a.key, { polygon: a.polygon.slice(0, -1), closed: false });
    return true;
  };

  /** Mostra a região inteira (os estados dela). */
  const fitRegion = (animate: boolean) => {
    const region = propsRef.current.fallbackBounds;
    if (region) mapRef.current?.fitBounds(region, { padding: 24, duration: animate ? 800 : 0 });
  };

  /** Enquadra o que já foi desenhado; sem nada, a região inteira. */
  const fit = (animate: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    const own = propsRef.current.areas.map((a) => a.polygon).filter((r) => r.length);
    const box = ringsBounds(own);
    const single = own.length === 1 && own[0].length === 1 ? own[0][0] : null;
    if (single) map.jumpTo({ center: single, zoom: 17 });
    else if (box) map.fitBounds(box, { padding: 56, maxZoom: 17, duration: animate ? 600 : 0 });
    else fitRegion(animate);
  };

  // Cria o mapa uma vez.
  useEffect(() => {
    let map: MapLibre;
    try {
      map = new MapLibre({
        container: elRef.current!,
        style: editorStyle(theme),
        center: [-60.02, -3.07],
        zoom: 11,
        maxZoom: 20,
        doubleClickZoom: false,
        dragRotate: false,
        pitchWithRotate: false,
        attributionControl: { compact: true },
        cancelPendingTileRequestsWhileZooming: true,
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.setMissingStyleImageResolver((id) => {
      if (map.hasImage(id)) return;
      const image = patternForId(id);
      if (image) map.addImage(id, image, { pixelRatio: 2 });
    });

    // Desenha o estado atual (formulário + arraste em curso) nas fontes, no máximo uma vez por quadro.
    let frame = 0;
    const paint = () => {
      frame = 0;
      const areasSource = map.getSource<GeoJSONSource>(AREAS);
      const contextSource = map.getSource<GeoJSONSource>(CONTEXT);
      const handlesSource = map.getSource<GeoJSONSource>(HANDLES);
      const regionSource = map.getSource<GeoJSONSource>(REGION);
      if (!areasSource || !contextSource || !handlesSource || !regionSource) return;
      const { areas: list, activeKey: active, context: ctx, regionUfs: ufs } = propsRef.current;
      const live = liveRef.current;
      const ringOf = (a: DraftArea) => (live && live.key === a.key ? live.ring : a.polygon);

      regionSource.setData(statesOutline(ufs));
      contextSource.setData(areasGeoJSON(ctx));
      areasSource.setData({
        type: 'FeatureCollection',
        features: list
          .filter((a) => ringOf(a).length >= 3 && (a.closed || a.key === active))
          .map((a): Feature => {
            const ring = ringOf(a);
            return {
              type: 'Feature',
              properties: { id: a.key, kind: a.kind, name: a.name, active: a.key === active, invalid: a.closed && selfIntersects(ring) },
              geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] },
            };
          }),
      });

      const area = list.find((a) => a.key === active);
      const handles: Feature[] = [];
      if (area) {
        const ring = ringOf(area);
        const drawing = !area.closed;
        const cursor = cursorRef.current;
        if (drawing && ring.length) {
          const path = cursor && !live ? [...ring, cursor] : ring;
          if (path.length >= 2)
            handles.push({ type: 'Feature', properties: { kind: area.kind }, geometry: { type: 'LineString', coordinates: path } });
        }
        if (!drawing) {
          ring.forEach((p, i) => {
            const q = ring[(i + 1) % ring.length];
            const [a, b] = [map.project(p), map.project(q)];
            // Lados curtos na tela ficam sem o ponto do meio (não dá para pegar)
            if (Math.hypot(a.x - b.x, a.y - b.y) < 28) return;
            handles.push({
              type: 'Feature',
              properties: { role: 'mid', index: i, kind: area.kind },
              geometry: { type: 'Point', coordinates: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] },
            });
          });
        }
        ring.forEach((p, i) =>
          handles.push({
            type: 'Feature',
            properties: { role: 'vertex', index: i, kind: area.kind, closer: drawing && i === 0 && ring.length >= 3 },
            geometry: { type: 'Point', coordinates: p },
          }),
        );
      }
      handlesSource.setData({ type: 'FeatureCollection', features: handles });
    };
    const draw = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    drawRef.current = draw;
    map.on('load', draw);
    // Os pontos do meio dependem do zoom (lados curtos na tela não ganham ponto)
    map.on('zoomend', draw);

    /* ---------- Arrastar pontos ---------- */
    let drag: Drag | null = null;
    let lastDragEnd = 0;
    let closedAt = 0;

    const onMove = (e: MapMouseEvent | MapTouchEvent) => {
      if (!drag || !liveRef.current) return;
      if (!drag.moved && Math.hypot(e.point.x - drag.x, e.point.y - drag.y) < 3) return;
      drag.moved = true;
      liveRef.current.ring[drag.at] = [round(e.lngLat.lng), round(e.lngLat.lat)];
      draw();
    };

    const onUp = () => {
      map.off('mousemove', onMove);
      map.off('touchmove', onMove);
      const d = drag;
      const live = liveRef.current;
      drag = null;
      liveRef.current = null;
      map.getCanvas().style.cursor = '';
      if (!d || !live) return;
      const area = propsRef.current.areas.find((a) => a.key === d.key);
      if (!area) return draw();
      if (!d.moved) {
        // Clique simples no primeiro ponto fecha a área
        if (!area.closed && d.at === 0 && area.polygon.length >= 3) {
          closedAt = performance.now();
          close();
        }
        lastDragEnd = performance.now();
        return draw();
      }
      lastDragEnd = performance.now();
      commit(d.key, { polygon: live.ring, closed: area.closed });
    };

    const onDown = (e: MapLayerMouseEvent | MapLayerTouchEvent) => {
      const area = activeArea();
      const touch = e.type === 'touchstart';
      if (!area || (touch && (e as MapLayerTouchEvent).points.length !== 1)) return;
      if (!touch && (e as MapLayerMouseEvent).originalEvent.button !== 0) return;
      const f = e.features?.[0];
      if (!f) return;
      e.preventDefault(); // o mapa não arrasta junto
      const index = Number(f.properties?.index);
      const ring = area.polygon.map((p) => [...p] as [number, number]);
      let at = index;
      if (f.properties?.role === 'mid') {
        // O ponto do meio vira um canto novo entre os dois vizinhos
        at = index + 1;
        ring.splice(at, 0, [round(e.lngLat.lng), round(e.lngLat.lat)]);
      }
      drag = { key: area.key, at, moved: f.properties?.role === 'mid', x: e.point.x, y: e.point.y };
      liveRef.current = { key: area.key, ring };
      map.getCanvas().style.cursor = 'grabbing';
      if (touch) {
        map.on('touchmove', onMove);
        map.once('touchend', onUp);
      } else {
        map.on('mousemove', onMove);
        map.once('mouseup', onUp);
      }
      draw();
    };
    for (const layer of HANDLE_LAYERS) {
      map.on('mousedown', layer, onDown);
      map.on('touchstart', layer, onDown);
    }

    /* ---------- Cliques ---------- */
    map.on('click', (e) => {
      if (performance.now() - lastDragEnd < 300) return;
      if (map.queryRenderedFeatures(e.point, { layers: HANDLE_LAYERS }).length) return;
      const area = activeArea();
      if (area && !area.closed) {
        const last = area.polygon[area.polygon.length - 1];
        if (last) {
          const lp = map.project(last);
          if (Math.hypot(lp.x - e.point.x, lp.y - e.point.y) < SAME_POINT_PX) return;
        }
        commit(area.key, { polygon: [...area.polygon, [round(e.lngLat.lng), round(e.lngLat.lat)]], closed: false });
        return;
      }
      // Fora do desenho: clicar numa área escolhe ela (o plantio fica por cima da área do núcleo)
      const picked = map.queryRenderedFeatures(e.point, { layers: PICK_LAYERS })[0];
      const key = picked?.properties?.id as string | undefined;
      if (key && key !== propsRef.current.activeKey) propsRef.current.onSelect(key);
    });

    const removeVertex = (index: number) => {
      const area = activeArea();
      if (!area || (area.closed && area.polygon.length <= 3)) return;
      commit(area.key, { polygon: area.polygon.filter((_, i) => i !== index), closed: area.closed });
    };

    map.on('dblclick', (e) => {
      e.preventDefault();
      const area = activeArea();
      if (!area) return;
      const vertex = map.queryRenderedFeatures(e.point, { layers: [VERTEX] })[0];
      if (vertex && area.closed) {
        // Os dois cliques que fecharam a área no primeiro ponto não removem esse ponto
        if (performance.now() - closedAt > 500) removeVertex(Number(vertex.properties?.index));
        return;
      }
      if (!area.closed && close()) closedAt = performance.now();
    });

    map.on('contextmenu', VERTEX, (e) => {
      e.preventDefault();
      e.originalEvent.preventDefault();
      const f = e.features?.[0];
      if (f) removeVertex(Number(f.properties?.index));
    });

    /* ---------- Cursor e linha até o mouse ---------- */
    map.on('mousemove', (e) => {
      if (drag) return;
      const area = activeArea();
      const over = map.queryRenderedFeatures(e.point, { layers: HANDLE_LAYERS })[0];
      const drawing = !!area && !area.closed;
      const canvas = map.getCanvas();
      if (over) canvas.style.cursor = over.properties?.closer ? 'pointer' : 'grab';
      else if (drawing) canvas.style.cursor = 'crosshair';
      else canvas.style.cursor = map.queryRenderedFeatures(e.point, { layers: PICK_LAYERS }).length ? 'pointer' : '';
      if (drawing) {
        cursorRef.current = [e.lngLat.lng, e.lngLat.lat];
        draw();
      }
    });
    map.on('mouseout', () => {
      cursorRef.current = null;
      draw();
    });

    // A primeira medida certa vem depois que o diálogo abre (o mapa nasce antes dele aparecer).
    const first = requestAnimationFrame(() => {
      map.resize();
      fit(false);
    });

    return () => {
      cancelAnimationFrame(first);
      if (frame) cancelAnimationFrame(frame);
      map.remove();
      mapRef.current = null;
    };
    // O tema vale o de quando o editor abriu (o diálogo é curto).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Formulário mudou (desenho, nome, área escolhida, referências, região): redesenha.
  const ufsKey = regionUfs.join(',');
  useEffect(() => {
    drawRef.current();
  }, [areas, activeKey, context, ufsKey]);

  // Trocar de área: a linha até o mouse recomeça; se a área escolhida está fora da tela, o mapa vai até ela.
  useEffect(() => {
    cursorRef.current = null;
    const map = mapRef.current;
    const area = propsRef.current.areas.find((a) => a.key === activeKey);
    const box = area && area.polygon.length >= 3 ? ringsBounds([area.polygon]) : null;
    if (!map || !box) return;
    const view = map.getBounds();
    const [w, s, e, n] = box;
    if (view.contains([w, s]) && view.contains([e, n])) return;
    map.fitBounds(box, { padding: 72, maxZoom: 18, duration: 600 });
  }, [activeKey]);

  // Trocar a região no formulário: o mapa vai até ela, inteira (mesmo com áreas já desenhadas).
  const fitted = useRef(fitKey);
  useEffect(() => {
    if (fitted.current === fitKey) return;
    fitted.current = fitKey;
    fitRegion(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  // Foto de satélite: liga a camada e troca as cores das áreas para as que aparecem sobre a foto.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      if (!map.getLayer(SATELLITE)) return false;
      map.setLayoutProperty(SATELLITE, 'visibility', satellite ? 'visible' : 'none');
      const palette = mapPalette(theme);
      paintColors(map, satellite ? COLORS.satellite : COLORS.map, satellite ? palette.topo.region : palette.region);
      return true;
    };
    if (apply()) return;
    map.once('load', apply);
    // O tema vale o de quando o editor abriu (o diálogo é curto).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satellite]);

  const locate = () => {
    if (!('geolocation' in navigator)) return setNotice('Este navegador não informa a localização.');
    setNotice('Procurando sua localização…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNotice('');
        mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 17, duration: 900 });
      },
      () => setNotice('Não foi possível obter sua localização (permita o acesso no navegador).'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Teclas com o mapa em foco: Enter fecha, Esc ou Backspace apagam o último ponto, Ctrl+Z desfaz.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
    const key = e.key;
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    } else if (key === 'Enter') {
      e.preventDefault();
      close();
    } else if (key === 'Escape' || key === 'Backspace' || key === 'Delete') {
      // Esc com pontos para apagar não fecha a janela do núcleo
      if (removeLastPoint()) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  };

  const area = areas.find((a) => a.key === activeKey);
  const what = area ? (area.kind === 'nucleo' ? 'da área do núcleo' : `de “${area.name || 'plantio'}”`) : '';
  const invalid = !!area?.closed && selfIntersects(area.polygon);
  let hint: string;
  if (!area) hint = 'Escolha uma área na lista (ou clique nela no mapa) para desenhar ou ajustar.';
  else if (!area.closed && !area.polygon.length) hint = `Clique no mapa para marcar o primeiro canto ${what}.`;
  else if (!area.closed && area.polygon.length < 3) hint = `Continue marcando os cantos ${what} (pelo menos 3).`;
  else if (!area.closed) hint = 'Clique no primeiro ponto, dê dois cliques ou aperte “Concluir” para fechar a área.';
  else if (invalid) hint = 'O contorno cruza a si mesmo: arraste os pontos para desfazer o laço.';
  else hint = 'Arraste os pontos para ajustar. Arraste o ponto do meio de um lado para criar um canto; dois cliques num ponto o removem.';

  const drawing = !!area && !area.closed;

  return (
    <div className="area-editor" onKeyDown={onKeyDown}>
      <div ref={elRef} className="area-editor-canvas" role="region" aria-label="Mapa para desenhar a área do núcleo e os plantios" />
      {failed ? (
        <p className="area-editor-failed" role="status">
          Não foi possível abrir o mapa neste navegador (o WebGL está desligado), então as áreas não podem ser desenhadas aqui.
        </p>
      ) : null}

      <div className="area-editor-top">
        <p className={`area-editor-hint${invalid ? ' is-invalid' : ''}`} aria-live="polite">
          {notice || hint}
        </p>
        <div className="area-editor-tools" role="toolbar" aria-label="Ferramentas do desenho">
          <button type="button" onClick={undo} disabled={!canUndo} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">
            <Undo size={18} />
          </button>
          {drawing && area.polygon.length ? (
            <button type="button" className="is-primary" onClick={() => close()} disabled={area.polygon.length < 3} title="Fechar a área">
              <Check size={18} />
              Concluir
            </button>
          ) : null}
        </div>
      </div>

      <div className="area-editor-side" role="group" aria-label="Visualização do mapa">
        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          aria-pressed={satellite}
          title={satellite ? 'Ver o mapa' : 'Ver a foto de satélite'}
          aria-label={satellite ? 'Ver o mapa' : 'Ver a foto de satélite'}
        >
          {satellite ? <MapIcon size={19} /> : <Satellite size={19} />}
        </button>
        <span aria-hidden="true" />
        <button type="button" onClick={() => fit(true)} title="Enquadrar as áreas" aria-label="Enquadrar as áreas">
          <Fit size={19} />
        </button>
        <span aria-hidden="true" />
        <button type="button" onClick={locate} title="Ir para minha localização" aria-label="Ir para minha localização">
          <Locate size={19} />
        </button>
        <span aria-hidden="true" />
        <button type="button" onClick={() => mapRef.current?.zoomIn()} title="Aproximar" aria-label="Aproximar">
          <Plus size={19} />
        </button>
        <span aria-hidden="true" />
        <button type="button" onClick={() => mapRef.current?.zoomOut()} title="Afastar" aria-label="Afastar">
          <Minus size={19} />
        </button>
      </div>
    </div>
  );
}
