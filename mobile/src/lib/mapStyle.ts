import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import type { ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { MapMode } from './mapSettings';

/**
 * Mapa escuro esverdeado do app (MapLibre), no mesmo tom do estilo antigo do Google Maps. Os dados vêm do
 * OpenFreeMap (gratuito, sem chave nem conta), o mesmo servidor de mapas da versão web.
 */
const TILES = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

const DARK = {
  land: '#0d1a13',
  natural: '#0f2016',
  park: '#14361f',
  residential: '#101d15',
  water: '#061a1f',
  waterLabel: '#3f6d73',
  building: '#142419',
  road: '#1c3325',
  roadCasing: '#0b160f',
  highway: '#28513a',
  label: '#8fb39a',
  labelHalo: '#08110c',
  roadLabel: '#7a9c84',
  boundary: '#25402f',
  /** Prédios em pé (3D e Relevo): um pouco mais claros que o chão, para as paredes aparecerem. */
  extrusion: '#2b5a3f',
};

/** Tema claro: as cores do mapa claro do painel web (chão creme, parques verdes, água azul e ruas brancas). */
const LIGHT: typeof DARK = {
  land: '#f0f3e4',
  natural: '#d0e8b5',
  park: '#bfe3a0',
  residential: '#ebeedc',
  water: '#9fd8ec',
  waterLabel: '#2c7c99',
  building: '#e5dfd0',
  road: '#ffffff',
  roadCasing: '#b5bea8',
  highway: '#ffe39a',
  label: '#2e3c34',
  labelHalo: '#ffffff',
  roadLabel: '#55635a',
  boundary: '#a2a799',
  extrusion: '#f0eadc',
};

export type MapScheme = 'dark' | 'light';

const MINOR = ['minor', 'service', 'track'];
const MAJOR = ['primary', 'secondary', 'tertiary', 'trunk'];

type Layers = StyleSpecification['layers'];
type Expr = ExpressionSpecification;

/** Largura (ou tamanho) que cresce com o zoom: [[zoom, valor], ...]. */
const byZoom = (stops: [number, number][], base = 1) => ['interpolate', ['exponential', base], ['zoom'], ...stops.flat()] as Expr;

/** Altitude: os mesmos tiles gratuitos e sem chave da versão web (Terrain Tiles, formato terrarium). */
export const TERRAIN_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const SATELLITE_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SATELLITE_ATTRIBUTION = 'Imagem: Esri, Maxar, Earthstar Geographics';
const DEM = {
  type: 'raster-dem' as const,
  tiles: [TERRAIN_TILES],
  tileSize: 256,
  maxzoom: 15,
  encoding: 'terrarium' as const,
  attribution: 'Relevo: Terrain Tiles',
};

/** Faixas de altitude do modo Relevo (metros → cor), as mesmas do tema escuro da web. */
const RELIEF: [number, string][] = [
  [0, '#1b3a2a'],
  [20, '#22462f'],
  [40, '#2b5336'],
  [60, '#37613c'],
  [90, '#4a6e40'],
  [130, '#607946'],
  [200, '#78824d'],
  [400, '#8c8156'],
  [800, '#9c8c6b'],
  [1500, '#bab2a2'],
];
const SHADES = {
  dark: { shadow: 'rgba(0, 0, 0, 0.55)', highlight: 'rgba(190, 245, 210, 0.16)', accent: 'rgba(0, 0, 0, 0.25)' },
  light: { shadow: 'rgba(55, 80, 45, 0.45)', highlight: 'rgba(255, 255, 255, 0.55)', accent: 'rgba(55, 80, 45, 0.2)' },
};

/** Cores do modo topográfico: a foto de satélite puxada para o verde-água, com curvas claras por cima (como na web). */
export const TOPO = {
  background: '#0b2723',
  tint: '#08776c',
  tintOpacity: 0.34,
  shade: { shadow: 'rgba(0, 18, 15, 0.55)', highlight: 'rgba(170, 255, 225, 0.16)', accent: 'rgba(0, 0, 0, 0.2)' },
  water: '#0a5168',
  waterLine: 'rgba(110, 225, 230, 0.55)',
  road: 'rgba(225, 255, 245, 0.42)',
  roadMinor: 'rgba(225, 255, 245, 0.22)',
  contour: 'rgba(220, 255, 245, 0.46)',
  contourMajor: 'rgba(235, 255, 250, 0.86)',
  contourLabel: '#e8fff6',
  contourHalo: 'rgba(4, 38, 33, 0.9)',
  label: '#f1fffa',
  labelHalo: 'rgba(3, 30, 26, 0.92)',
  waterLabel: '#a8eef7',
} as const;

/** Contorno tracejado da região em foco: verde claro (sobre a foto do topográfico, mais claro ainda). */
export const REGION_COLOR = { map: '#3dcb7f', topo: '#8ef0b6' } as const;

/** Primeira camada de nomes: o que o app desenha por cima do estilo (curvas, região) entra embaixo dela. */
export const LABELS_BEFORE = 'water-name';

/** Faixas de cor por altitude: degraus nítidos, como num mapa hipsométrico. */
function reliefBands(): Expr {
  const expr: unknown[] = ['interpolate', ['linear'], ['elevation']];
  RELIEF.forEach(([height, color], i) => {
    if (i > 0) expr.push(height - 0.5, RELIEF[i - 1][1]);
    expr.push(height, color);
  });
  return expr as Expr;
}

/** Nomes de rios, ruas, bairros e cidades (a mesma lista em todos os modos, só muda a cor). */
function labelLayers(c: { label: string; halo: string; road: string; water: string }): Layers {
  return [
    {
      id: 'water-name',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'water_name',
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12 },
      paint: { 'text-color': c.water, 'text-halo-color': c.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'transportation_name',
      minzoom: 14,
      layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11 },
      paint: { 'text-color': c.road, 'text-halo-color': c.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'place-minor',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'village', 'hamlet']]],
      minzoom: 11,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': 11,
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
      },
      paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1.4 },
    },
    {
      id: 'place-major',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'state']]],
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 16] },
      paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1.6 },
    },
  ];
}

/**
 * Estilo do mapa em cada modo. O MapLibre do app ainda não levanta o terreno em 3D (só a web faz isso); aqui o
 * relevo aparece pelas faixas de cor e pela sombra das encostas, com a câmera inclinada.
 */
export function buildMapStyle(mode: MapMode, scheme: MapScheme = 'dark'): StyleSpecification {
  if (mode === 'topo') return topoStyle();
  if (mode === 'satelite') return satelliteStyle(scheme);
  const C = scheme === 'light' ? LIGHT : DARK;
  const SHADE = SHADES[scheme];
  const relief = mode === 'relevo';
  const extruded = mode !== '2d';
  const layers: Layers = [
    { id: 'background', type: 'background', paint: { 'background-color': C.land } },
    {
      id: 'landcover',
      type: 'fill',
      source: 'omt',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland', 'wetland', 'scrub']]],
      paint: { 'fill-color': C.natural, 'fill-opacity': 0.9 },
    },
    {
      id: 'landuse-residential',
      type: 'fill',
      source: 'omt',
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
      paint: { 'fill-color': C.residential },
    },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': C.park, 'fill-opacity': 0.85 } },
  ];
  if (relief) {
    layers.push(
      { id: 'relief-bands', type: 'color-relief', source: 'relief-dem', paint: { 'color-relief-color': reliefBands() as never, 'color-relief-opacity': 0.7 } },
      {
        id: 'relief-shade',
        type: 'hillshade',
        source: 'relief-dem',
        paint: {
          'hillshade-exaggeration': 0.6,
          'hillshade-shadow-color': SHADE.shadow,
          'hillshade-highlight-color': SHADE.highlight,
          'hillshade-accent-color': SHADE.accent,
        },
      },
    );
  }
  layers.push(
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': C.water } },
    {
      id: 'waterway',
      type: 'line',
      source: 'omt',
      'source-layer': 'waterway',
      paint: { 'line-color': C.water, 'line-width': byZoom([[8, 0.5], [16, 3]]) },
    },
  );
  if (!extruded) {
    layers.push({
      id: 'building',
      type: 'fill',
      source: 'omt',
      'source-layer': 'building',
      minzoom: 14,
      paint: { 'fill-color': C.building, 'fill-opacity': byZoom([[14, 0], [15, 0.9]]) },
    });
  }
  layers.push(
    {
      id: 'boundary',
      type: 'line',
      source: 'omt',
      'source-layer': 'boundary',
      filter: ['<=', ['get', 'admin_level'], 4],
      paint: { 'line-color': C.boundary, 'line-width': 1, 'line-dasharray': [3, 2] },
    },
    {
      id: 'road-casing',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['in', ['get', 'class'], ['literal', [...MINOR, ...MAJOR, 'motorway']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': C.roadCasing, 'line-width': byZoom([[12, 1.5], [18, 22]], 1.5) },
    },
    {
      id: 'road-minor',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', MINOR]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': C.road, 'line-width': byZoom([[12, 0.6], [18, 16]], 1.5) },
    },
    {
      id: 'road-major',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', MAJOR]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': C.road, 'line-width': byZoom([[8, 0.6], [18, 20]], 1.5) },
    },
    {
      id: 'road-motorway',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'motorway'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': C.highway, 'line-width': byZoom([[6, 0.8], [18, 24]], 1.5) },
    },
  );
  // Prédios em pé (3D e Relevo): depois das ruas, para cobrirem o que fica atrás deles
  if (extruded) {
    layers.push({
      id: 'building-3d',
      type: 'fill-extrusion',
      source: 'omt',
      'source-layer': 'building',
      minzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': C.extrusion,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.94,
        'fill-extrusion-vertical-gradient': true,
      },
    });
  }
  layers.push(...labelLayers({ label: C.label, halo: C.labelHalo, road: C.roadLabel, water: C.waterLabel }));

  return {
    version: 8,
    name: `meu-plantio-${mode}-${scheme}`,
    glyphs: GLYPHS,
    sources: { omt: { type: 'vector', url: TILES }, ...(relief ? { 'relief-dem': DEM } : {}) },
    // Luz de cima e um pouco de lado: as paredes dos prédios ficam em tons diferentes
    ...(extruded ? { light: { anchor: 'viewport', position: [1.4, 210, 35], color: '#d8ffe6', intensity: 0.35 } } : {}),
    layers,
  } as StyleSpecification;
}

/** Topográfico: foto de satélite em verde-água, sombra das encostas e ruas finas (as curvas entram pelo app). */
function topoStyle(): StyleSpecification {
  const t = TOPO;
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return {
    version: 8,
    name: 'meu-plantio-topo',
    glyphs: GLYPHS,
    sources: {
      omt: { type: 'vector', url: TILES },
      satellite: { type: 'raster', tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: 18, attribution: SATELLITE_ATTRIBUTION },
      'relief-dem': DEM,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': t.background } },
      {
        id: 'satellite',
        type: 'raster',
        source: 'satellite',
        paint: {
          'raster-saturation': -0.2,
          'raster-contrast': 0.28,
          'raster-hue-rotate': 22,
          'raster-brightness-min': 0,
          'raster-brightness-max': 0.88,
          'raster-fade-duration': 150,
        },
      },
      // Véu de cor por cima da foto: deixa tudo no mesmo tom
      { id: 'topo-tint', type: 'background', paint: { 'background-color': t.tint, 'background-opacity': t.tintOpacity } },
      {
        id: 'topo-shade',
        type: 'hillshade',
        source: 'relief-dem',
        paint: {
          'hillshade-exaggeration': 0.5,
          'hillshade-shadow-color': t.shade.shadow,
          'hillshade-highlight-color': t.shade.highlight,
          'hillshade-accent-color': t.shade.accent,
        },
      },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': t.water, 'fill-opacity': 0.6 } },
      {
        id: 'water-outline',
        type: 'line',
        source: 'omt',
        'source-layer': 'water',
        minzoom: 8,
        paint: { 'line-color': t.waterLine, 'line-width': byZoom([[8, 0.5], [14, 1.2], [18, 2]]) },
      },
      {
        id: 'topo-road-major',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        minzoom: 9,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
        layout: round,
        paint: { 'line-color': t.road, 'line-width': byZoom([[9, 0.6], [14, 1.6], [18, 4]]) },
      },
      {
        id: 'topo-road-minor',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: ['in', ['get', 'class'], ['literal', ['tertiary', 'minor']]],
        layout: round,
        paint: { 'line-color': t.roadMinor, 'line-width': byZoom([[13, 0.5], [16, 1.2], [18, 2.4]]) },
      },
      ...labelLayers({ label: t.label, halo: t.labelHalo, road: t.label, water: t.waterLabel }),
    ],
  } as StyleSpecification;
}

/** Mapa plano (o de sempre): também é o dos seletores de local e de área. */
export const MAP_STYLE = buildMapStyle('2d');
const LIGHT_MAP_STYLE = buildMapStyle('2d', 'light');

/** Mapa plano no tema do app. */
export const mapStyleFor = (scheme: MapScheme) => (scheme === 'light' ? LIGHT_MAP_STYLE : MAP_STYLE);

/**
 * Foto de satélite (Esri World Imagery) em cores reais: é o modo Satélite do mapa e ajuda a desenhar o contorno
 * exato de um sítio ou plantio. Por cima vão os limites de estados e países e os mesmos nomes do mapa comum, em
 * branco com contorno escuro para ler sobre a foto. No tema escuro a foto fica um pouco menos clara.
 */
function satelliteStyle(scheme: MapScheme): StyleSpecification {
  return {
    version: 8,
    name: `meu-plantio-satelite-${scheme}`,
    glyphs: GLYPHS,
    sources: {
      omt: { type: 'vector', url: TILES },
      satellite: { type: 'raster', tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: 19, attribution: SATELLITE_ATTRIBUTION },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': scheme === 'light' ? '#46593f' : '#2a3a27' } },
      {
        id: 'satellite',
        type: 'raster',
        source: 'satellite',
        paint: {
          'raster-saturation': 0.08,
          'raster-contrast': 0.06,
          'raster-brightness-max': scheme === 'light' ? 1 : 0.9,
          'raster-fade-duration': 150,
        },
      },
      {
        id: 'boundary',
        type: 'line',
        source: 'omt',
        'source-layer': 'boundary',
        filter: ['<=', ['get', 'admin_level'], 4],
        paint: { 'line-color': 'rgba(255,255,255,0.55)', 'line-width': 1.2, 'line-dasharray': [3, 2] },
      },
      ...labelLayers({ label: '#ffffff', halo: 'rgba(0,0,0,0.8)', road: '#f2f2f2', water: '#c4e8ff' }),
    ],
  } as StyleSpecification;
}

/** A foto de satélite dos seletores de local e de área. */
export const SATELLITE_STYLE = satelliteStyle('dark');

/** Cores das áreas nos mapas: núcleo em verde, plantios em âmbar. */
export const AREA_COLORS = { nucleo: '#4BE38F', plantio: '#F5B83D' } as const;
