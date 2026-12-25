import type { ExpressionSpecification, LayerSpecification, StyleSpecification, SymbolLayerSpecification } from 'maplibre-gl';
import type { MapMode, MapSettings } from './mapSettings';
import type { ThemeMode } from './theme';

/**
 * Estilo ilustrado do mapa (cores chapadas, ruas com contorno, árvores desenhadas),
 * montado aqui em vez de baixar um estilo pronto: assim segue as cores do app nos dois temas.
 *
 * Dados (esquema OpenMapTiles), fontes e relevo vêm de serviços gratuitos e sem chave.
 * Em produção dá para trocar cada um pelas variáveis VITE_MAP_* (veja o README).
 */
const env = import.meta.env;
const ESRI_ATTRIBUTION = 'Imagem: <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics e comunidade GIS';
export const MAP_SOURCES = {
  vector: env.VITE_MAP_VECTOR_URL || 'https://tiles.openfreemap.org/planet',
  glyphs: env.VITE_MAP_GLYPHS_URL || 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  font: env.VITE_MAP_FONT || 'Noto Sans',
  terrain: env.VITE_MAP_TERRAIN_URL || 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  terrainEncoding: (env.VITE_MAP_TERRAIN_ENCODING === 'mapbox' ? 'mapbox' : 'terrarium') as 'mapbox' | 'terrarium',
  /** Imagem de satélite dos modos satélite e topográfico (tiles raster com {z}/{x}/{y} ou {z}/{y}/{x}). */
  satellite: env.VITE_MAP_SATELLITE_URL || 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  satelliteAttribution: env.VITE_MAP_SATELLITE_ATTRIBUTION || (env.VITE_MAP_SATELLITE_URL ? '' : ESRI_ATTRIBUTION),
};

export const MODE_PITCH: Record<MapMode, number> = { '2d': 0, satelite: 0, '3d': 55, relevo: 62, topo: 50 };
/** Modos vistos de cima, com o norte para cima e sem inclinar (2D e satélite). */
export const isFlatMode = (mode: MapMode) => MODE_PITCH[mode] === 0;
/** Manaus é quase plana: o terreno sobe um pouco mais que o real para o relevo aparecer. */
const TERRAIN_EXAGGERATION = 2.5;
/** Fonte GeoJSON das curvas de nível do modo topográfico (preenchida por lib/contours). */
export const CONTOUR_SOURCE = 'contours';

/**
 * Contorno tracejado dos estados da região em foco (preenchido por components/PlantMap), o mesmo
 * tracejado andando das áreas do gráfico de plantio. O MapLibre não anima o deslocamento do tracejado e
 * trocar o `line-dasharray` refaz a geometria; então há uma camada por fase, cada uma com o tracejado
 * um pouco adiante, e o mapa acende uma de cada vez (trocar a opacidade só redesenha).
 */
export const REGION_SOURCE = 'region-outline';
export const REGION_PHASES = 8;
export const REGION_OPACITY = 0.9;
export const regionLayerId = (phase: number) => `region-outline-${phase}`;
/** [traço, vão] em larguras da linha, como o 4 4 do gráfico. */
const REGION_DASH: [number, number] = [2, 2];

/** Cores do modo topográfico: a foto de satélite puxada para o verde-água, com curvas claras por cima. */
export interface TopoPalette {
  background: string;
  imagery: { saturation: number; contrast: number; hueRotate: number; brightnessMin: number; brightnessMax: number };
  tint: string;
  tintOpacity: number;
  shade: { shadow: string; highlight: string; accent: string };
  water: string;
  waterOpacity: number;
  waterLine: string;
  road: string;
  roadMinor: string;
  contour: string;
  contourMajor: string;
  contourLabel: string;
  contourHalo: string;
  label: string;
  labelHalo: string;
  waterLabel: string;
  region: string;
  sky: { sky: string; horizon: string; fog: string };
}

export interface MapPalette {
  land: string;
  residential: string;
  institutional: string;
  industrial: string;
  farmland: string;
  grass: string;
  park: string;
  parkLine: string;
  wood: string;
  wetland: string;
  sand: string;
  water: string;
  waterLine: string;
  casing: string;
  road: string;
  roadMajor: string;
  motorway: string;
  motorwayCasing: string;
  path: string;
  rail: string;
  runway: string;
  building: string;
  buildingSide: string;
  buildingLine: string;
  extrusion: string;
  reserve: string;
  boundary: string;
  label: string;
  labelHalo: string;
  roadLabel: string;
  waterLabel: string;
  /** Contorno tracejado da região em foco. */
  region: string;
  tree: { canopy: string; light: string; outline: string; trunk: string };
  /** Faixas de altitude (metros → cor), desenhadas em degraus como num mapa ilustrado. */
  relief: [number, string][];
  shade: { shadow: string; highlight: string; accent: string };
  sky: { sky: string; horizon: string; fog: string };
  topo: TopoPalette;
}

const DARK: MapPalette = {
  land: '#1a2320',
  residential: '#1e2825',
  institutional: '#212a2b',
  industrial: '#222725',
  farmland: '#1f2b22',
  grass: '#1f3427',
  park: '#21412c',
  parkLine: '#2f5c3c',
  wood: '#1c3a26',
  wetland: '#1b3430',
  sand: '#2e2c22',
  water: '#15414c',
  waterLine: '#2a6b79',
  casing: '#0b100e',
  road: '#4a5853',
  roadMajor: '#5c6d66',
  motorway: '#6f857a',
  motorwayCasing: '#090e0c',
  path: '#3e4c46',
  rail: '#3b4642',
  runway: '#2d3633',
  building: '#2d3734',
  buildingSide: '#111715',
  buildingLine: '#0e1412',
  extrusion: '#3b4843',
  reserve: '#3d8a57',
  boundary: '#5b6b65',
  label: '#d8e2de',
  labelHalo: '#0c1210',
  roadLabel: '#a9b9b3',
  waterLabel: '#86cad8',
  region: '#3dcb7f',
  tree: { canopy: '#2f7146', light: '#4a9a63', outline: '#0e2416', trunk: '#3d2d22' },
  relief: [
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
  ],
  shade: { shadow: 'rgba(0, 0, 0, 0.55)', highlight: 'rgba(190, 245, 210, 0.16)', accent: 'rgba(0, 0, 0, 0.25)' },
  sky: { sky: '#0d1915', horizon: '#20402f', fog: '#15211d' },
  topo: {
    background: '#0b2723',
    imagery: { saturation: -0.2, contrast: 0.28, hueRotate: 22, brightnessMin: 0, brightnessMax: 0.88 },
    tint: '#08776c',
    tintOpacity: 0.34,
    shade: { shadow: 'rgba(0, 18, 15, 0.55)', highlight: 'rgba(170, 255, 225, 0.16)', accent: 'rgba(0, 0, 0, 0.2)' },
    water: '#0a5168',
    waterOpacity: 0.6,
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
    region: '#8ef0b6',
    sky: { sky: '#0a1f1b', horizon: '#1f4d43', fog: '#12342e' },
  },
};

const LIGHT: MapPalette = {
  land: '#f0f3e4',
  residential: '#ebeedc',
  institutional: '#efe9df',
  industrial: '#e8e6dc',
  farmland: '#e9efcf',
  grass: '#d0e8b5',
  park: '#bfe3a0',
  parkLine: '#8bc46e',
  wood: '#acd68c',
  wetland: '#cde8d8',
  sand: '#f5e8bb',
  water: '#9fd8ec',
  waterLine: '#6bbcd9',
  casing: '#b5bea8',
  road: '#ffffff',
  roadMajor: '#fff8dc',
  motorway: '#ffe39a',
  motorwayCasing: '#d1b05a',
  path: '#c5ccb8',
  rail: '#b3baa7',
  runway: '#d9dccf',
  building: '#e5dfd0',
  buildingSide: '#c7bfa8',
  buildingLine: '#b2aa93',
  extrusion: '#f0eadc',
  reserve: '#5aa548',
  boundary: '#a2a799',
  label: '#2e3c34',
  labelHalo: '#ffffff',
  roadLabel: '#55635a',
  waterLabel: '#2c7c99',
  region: '#077e41',
  tree: { canopy: '#75c058', light: '#9bd87b', outline: '#3e7c33', trunk: '#8a6a4a' },
  relief: [
    [0, '#d7edc1'],
    [20, '#c9e6ad'],
    [40, '#bcdf9c'],
    [60, '#b1d68b'],
    [90, '#c3d589'],
    [130, '#d8d690'],
    [200, '#e6d39a'],
    [400, '#e2c193'],
    [800, '#d8b393'],
    [1500, '#f4efe8'],
  ],
  shade: { shadow: 'rgba(55, 80, 45, 0.45)', highlight: 'rgba(255, 255, 255, 0.55)', accent: 'rgba(55, 80, 45, 0.2)' },
  sky: { sky: '#bde5f5', horizon: '#eef6e9', fog: '#e7f0df' },
  topo: {
    background: '#5f8f82',
    imagery: { saturation: -0.15, contrast: 0.2, hueRotate: 22, brightnessMin: 0.1, brightnessMax: 1 },
    tint: '#2fae95',
    tintOpacity: 0.28,
    shade: { shadow: 'rgba(10, 50, 42, 0.45)', highlight: 'rgba(255, 255, 255, 0.3)', accent: 'rgba(10, 50, 42, 0.18)' },
    water: '#2b8fb0',
    waterOpacity: 0.5,
    waterLine: 'rgba(225, 250, 255, 0.7)',
    road: 'rgba(255, 255, 255, 0.6)',
    roadMinor: 'rgba(255, 255, 255, 0.35)',
    contour: 'rgba(255, 255, 255, 0.45)',
    contourMajor: 'rgba(255, 255, 255, 0.82)',
    contourLabel: '#ffffff',
    contourHalo: 'rgba(20, 70, 60, 0.85)',
    label: '#ffffff',
    labelHalo: 'rgba(15, 60, 52, 0.9)',
    waterLabel: '#e2fbff',
    region: '#d6ffe7',
    sky: { sky: '#bfe8df', horizon: '#e6f5ef', fog: '#d4ebe4' },
  },
};

export function mapPalette(theme: ThemeMode) {
  return theme === 'dark' ? DARK : LIGHT;
}

/* ---------- Ajudantes de expressão ---------- */
const name: ExpressionSpecification = ['coalesce', ['get', 'name:pt'], ['get', 'name']];
const classIs = (...classes: string[]): ExpressionSpecification => ['match', ['get', 'class'], classes, true, false];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];

/** O tracejado [traço, vão] deslocado `s` (0 ≤ s < traço + vão), sempre começando por um traço (que pode ter 0). */
function dashAt([dash, gap]: [number, number], s: number): number[] {
  return s < dash ? [dash - s, gap, s, 0] : [0, dash + gap - s, dash, s - dash];
}

/** As camadas do contorno da região, uma por fase do tracejado: só a primeira acesa (o mapa anima as outras). */
function regionOutlineLayers(color: string): LayerSpecification[] {
  const period = REGION_DASH[0] + REGION_DASH[1];
  return Array.from({ length: REGION_PHASES }, (_, i) => ({
    id: regionLayerId(i),
    type: 'line' as const,
    source: REGION_SOURCE,
    layout: { 'line-join': 'round' as const },
    paint: {
      'line-color': color,
      'line-width': byZoom([[3, 1.6], [10, 2.4]]),
      'line-dasharray': dashAt(REGION_DASH, (i * period) / REGION_PHASES),
      'line-opacity': i === 0 ? REGION_OPACITY : 0,
      'line-opacity-transition': { duration: 0, delay: 0 },
    },
  }));
}

const emptyGeoJson = () => ({ type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } });

function byZoom(stops: [number, number][], base = 1.6): ExpressionSpecification {
  return ['interpolate', ['exponential', base], ['zoom'], ...stops.flat()] as ExpressionSpecification;
}

/** Contorno de rua: a largura da rua mais a borda (que só engrossa de perto). */
function casingOf(stops: [number, number][]) {
  return byZoom(stops.map(([z, w]) => [z, w + (z >= 14 ? 3.2 : z >= 12 ? 1.6 : 0.6)] as [number, number]));
}

/** Degraus nítidos entre as faixas de altitude: cada cor vale até meio metro antes da próxima. */
function reliefBands(stops: [number, string][]): ExpressionSpecification {
  const expr: (string | number | unknown[])[] = ['interpolate', ['linear'], ['elevation']];
  stops.forEach(([height, color], i) => {
    if (i > 0) expr.push(height - 0.5, stops[i - 1][1]);
    expr.push(height, color);
  });
  return expr as ExpressionSpecification;
}

const fonts = () => ({
  regular: [`${MAP_SOURCES.font} Regular`],
  bold: [`${MAP_SOURCES.font} Bold`],
  italic: [`${MAP_SOURCES.font} Italic`],
});

/* Larguras das ruas por grupo (px por zoom) */
const ROADS = {
  motorway: { classes: ['motorway', 'trunk'], widths: [[7, 1], [12, 3], [14, 5.5], [16, 12], [18, 28]] as [number, number][], minzoom: 5 },
  major: { classes: ['primary', 'secondary'], widths: [[9, 0.8], [12, 2.2], [14, 4.4], [16, 9.5], [18, 22]] as [number, number][], minzoom: 8 },
  minor: { classes: ['tertiary', 'minor', 'busway'], widths: [[11, 0.6], [14, 2.8], [16, 7], [18, 18]] as [number, number][], minzoom: 11 },
  service: { classes: ['service', 'track', 'raceway'], widths: [[14, 1], [16, 3.4], [18, 9]] as [number, number][], minzoom: 14 },
};

export function treeImageId(theme: ThemeMode, density: 'dense' | 'sparse') {
  return `trees-${density}-${theme}`;
}

/**
 * Estilo completo para o tema e as opções do painel de camadas.
 * Trocar de tema ou de modo gera outro estilo; o mapa aplica só a diferença (setStyle com diff).
 */
export function buildMapStyle(theme: ThemeMode, settings: MapSettings): StyleSpecification {
  if (settings.mode === 'topo') return buildTopoStyle(theme, settings);
  if (settings.mode === 'satelite') return buildSatelliteStyle(theme, settings);
  const p = mapPalette(theme);
  const relief = settings.mode === 'relevo';
  const extruded = !isFlatMode(settings.mode);
  const labels = settings.labels ? 'visible' : 'none';
  const trees = settings.trees ? 'visible' : 'none';
  const omt = 'omt';

  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': p.land } },

    /* Uso do solo */
    {
      id: 'landuse-residential',
      type: 'fill',
      source: omt,
      'source-layer': 'landuse',
      minzoom: 10,
      filter: classIs('residential', 'suburb', 'quarter', 'neighbourhood'),
      paint: { 'fill-color': p.residential },
    },
    {
      id: 'landuse-institutional',
      type: 'fill',
      source: omt,
      'source-layer': 'landuse',
      minzoom: 12,
      filter: classIs('school', 'university', 'college', 'kindergarten', 'hospital', 'library'),
      paint: { 'fill-color': p.institutional },
    },
    {
      id: 'landuse-industrial',
      type: 'fill',
      source: omt,
      'source-layer': 'landuse',
      minzoom: 11,
      filter: classIs('industrial', 'commercial', 'retail', 'garages', 'railway'),
      paint: { 'fill-color': p.industrial },
    },
    { id: 'landcover-farmland', type: 'fill', source: omt, 'source-layer': 'landcover', filter: classIs('farmland'), paint: { 'fill-color': p.farmland } },
    { id: 'landcover-wetland', type: 'fill', source: omt, 'source-layer': 'landcover', filter: classIs('wetland'), paint: { 'fill-color': p.wetland } },
    { id: 'landcover-sand', type: 'fill', source: omt, 'source-layer': 'landcover', filter: classIs('sand'), paint: { 'fill-color': p.sand } },
    {
      id: 'landcover-grass',
      type: 'fill',
      source: omt,
      'source-layer': 'landcover',
      filter: ['all', classIs('grass'), ['!', ['match', ['get', 'subclass'], ['park', 'garden', 'recreation_ground', 'village_green'], true, false]]],
      paint: { 'fill-color': p.grass },
    },
    { id: 'landcover-wood', type: 'fill', source: omt, 'source-layer': 'landcover', filter: classIs('wood'), paint: { 'fill-color': p.wood } },
    {
      id: 'landcover-wood-trees',
      type: 'fill',
      source: omt,
      'source-layer': 'landcover',
      minzoom: 12,
      filter: classIs('wood'),
      layout: { visibility: trees },
      paint: { 'fill-pattern': treeImageId(theme, 'dense') },
    },
    {
      id: 'landcover-park',
      type: 'fill',
      source: omt,
      'source-layer': 'landcover',
      filter: ['all', classIs('grass'), ['match', ['get', 'subclass'], ['park', 'garden', 'recreation_ground', 'village_green'], true, false]],
      paint: { 'fill-color': p.park },
    },
    {
      id: 'landcover-park-trees',
      type: 'fill',
      source: omt,
      'source-layer': 'landcover',
      minzoom: 13,
      filter: ['all', classIs('grass'), ['match', ['get', 'subclass'], ['park', 'garden', 'recreation_ground', 'village_green'], true, false]],
      layout: { visibility: trees },
      paint: { 'fill-pattern': treeImageId(theme, 'sparse') },
    },
    {
      id: 'landcover-park-outline',
      type: 'line',
      source: omt,
      'source-layer': 'landcover',
      minzoom: 13,
      filter: ['all', classIs('grass'), ['match', ['get', 'subclass'], ['park', 'garden', 'recreation_ground', 'village_green'], true, false]],
      paint: { 'line-color': p.parkLine, 'line-width': byZoom([[13, 1], [17, 2.4]]) },
    },
    /* Reservas e áreas protegidas: só o contorno tracejado, para não esconder a mata */
    {
      id: 'park-reserve',
      type: 'line',
      source: omt,
      'source-layer': 'park',
      minzoom: 9,
      paint: { 'line-color': p.reserve, 'line-opacity': 0.7, 'line-width': byZoom([[9, 1], [15, 2.4]]), 'line-dasharray': [3, 2] },
    },
  ];

  if (relief) {
    layers.push(
      {
        id: 'relief-bands',
        type: 'color-relief',
        source: 'relief-dem',
        paint: { 'color-relief-color': reliefBands(p.relief), 'color-relief-opacity': theme === 'dark' ? 0.7 : 0.6 },
      },
      {
        id: 'relief-shade',
        type: 'hillshade',
        source: 'relief-dem',
        paint: {
          'hillshade-exaggeration': 0.6,
          'hillshade-shadow-color': p.shade.shadow,
          'hillshade-highlight-color': p.shade.highlight,
          'hillshade-accent-color': p.shade.accent,
        },
      },
    );
  }

  layers.push(
    /* Água: cor chapada com borda, como num desenho */
    { id: 'water', type: 'fill', source: omt, 'source-layer': 'water', filter: notTunnel, paint: { 'fill-color': p.water } },
    {
      id: 'water-outline',
      type: 'line',
      source: omt,
      'source-layer': 'water',
      minzoom: 8,
      filter: notTunnel,
      paint: { 'line-color': p.waterLine, 'line-width': byZoom([[8, 0.6], [14, 1.6], [18, 3]]) },
    },
    {
      id: 'waterway-river',
      type: 'line',
      source: omt,
      'source-layer': 'waterway',
      filter: ['all', classIs('river', 'canal'), notTunnel],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.waterLine, 'line-width': byZoom([[8, 0.8], [12, 2], [16, 7], [18, 14]]) },
    },
    {
      id: 'waterway-stream',
      type: 'line',
      source: omt,
      'source-layer': 'waterway',
      minzoom: 13,
      filter: ['all', classIs('stream', 'ditch', 'drain'), notTunnel],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.waterLine, 'line-width': byZoom([[13, 0.8], [16, 2], [18, 4]]) },
    },

    /* Aeroportos */
    { id: 'aeroway-area', type: 'fill', source: omt, 'source-layer': 'aeroway', minzoom: 11, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': p.runway } },
    {
      id: 'aeroway-runway',
      type: 'line',
      source: omt,
      'source-layer': 'aeroway',
      minzoom: 11,
      filter: ['all', ['==', ['geometry-type'], 'LineString'], classIs('runway', 'taxiway')],
      paint: { 'line-color': p.runway, 'line-width': byZoom([[11, 2], [14, 10], [17, 40]]) },
    },
  );

  /* Ruas: primeiro todos os contornos (do menor para o maior), depois todos os preenchimentos */
  const groups = [ROADS.service, ROADS.minor, ROADS.major, ROADS.motorway];
  for (const g of groups) {
    layers.push({
      id: `road-${g.classes[0]}-casing`,
      type: 'line',
      source: omt,
      'source-layer': 'transportation',
      minzoom: g.minzoom,
      filter: ['all', classIs(...g.classes), notTunnel],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': g === ROADS.motorway ? p.motorwayCasing : p.casing, 'line-width': casingOf(g.widths) },
    });
  }
  layers.push({
    id: 'road-path',
    type: 'line',
    source: omt,
    'source-layer': 'transportation',
    minzoom: 15,
    filter: ['all', classIs('path'), notTunnel],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': p.path, 'line-width': byZoom([[15, 1], [18, 2.6]]), 'line-dasharray': [1.5, 1.5] },
  });
  for (const g of groups) {
    const color = g === ROADS.motorway ? p.motorway : g === ROADS.major ? p.roadMajor : p.road;
    layers.push({
      id: `road-${g.classes[0]}`,
      type: 'line',
      source: omt,
      'source-layer': 'transportation',
      minzoom: g.minzoom,
      filter: ['all', classIs(...g.classes), notTunnel],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': byZoom(g.widths) },
    });
  }
  layers.push({
    id: 'railway',
    type: 'line',
    source: omt,
    'source-layer': 'transportation',
    minzoom: 12,
    filter: ['all', classIs('rail', 'transit'), notTunnel],
    paint: { 'line-color': p.rail, 'line-width': byZoom([[12, 1], [16, 2.6]]), 'line-dasharray': [3, 2] },
  });

  /* Prédios: no 2D, um "lado" deslocado dá a impressão de altura; no 3D, ficam em pé */
  if (extruded) {
    layers.push({
      id: 'building-3d',
      type: 'fill-extrusion',
      source: omt,
      'source-layer': 'building',
      minzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': p.extrusion,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.94,
        'fill-extrusion-vertical-gradient': true,
      },
    });
  } else {
    layers.push(
      {
        id: 'building-side',
        type: 'fill',
        source: omt,
        'source-layer': 'building',
        minzoom: 14,
        paint: {
          'fill-color': p.buildingSide,
          'fill-translate': ['interpolate', ['linear'], ['zoom'], 14, ['literal', [1, 1]], 18, ['literal', [4, 4]]],
        },
      },
      { id: 'building', type: 'fill', source: omt, 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': p.building } },
      {
        id: 'building-outline',
        type: 'line',
        source: omt,
        'source-layer': 'building',
        minzoom: 15,
        paint: { 'line-color': p.buildingLine, 'line-width': byZoom([[15, 0.6], [18, 1.6]]) },
      },
    );
  }

  layers.push({
    id: 'boundary-state',
    type: 'line',
    source: omt,
    'source-layer': 'boundary',
    minzoom: 3,
    filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
    paint: { 'line-color': p.boundary, 'line-width': byZoom([[3, 0.8], [10, 1.6]]), 'line-dasharray': [4, 2], 'line-opacity': 0.6 },
  });

  layers.push(...regionOutlineLayers(p.region));
  layers.push(...labelLayers(p, labels));

  const style: StyleSpecification = {
    version: 8,
    name: `meu-plantio-${theme}-${settings.mode}`,
    glyphs: MAP_SOURCES.glyphs,
    sources: {
      [omt]: { type: 'vector', url: MAP_SOURCES.vector },
      [REGION_SOURCE]: emptyGeoJson(),
    },
    layers,
  };

  if (relief) addTerrain(style);
  if (extruded) style.sky = skyOf(p.sky);
  return style;
}

/** Fontes de altitude: uma para o terreno em 3D, outra para as cores e a sombra (recomendação do MapLibre). */
function addTerrain(style: StyleSpecification) {
  const dem = {
    type: 'raster-dem' as const,
    tiles: [MAP_SOURCES.terrain],
    tileSize: 256,
    maxzoom: 15,
    encoding: MAP_SOURCES.terrainEncoding,
    attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Relevo: Terrain Tiles</a>',
  };
  style.sources['terrain-dem'] = dem;
  style.sources['relief-dem'] = dem;
  style.terrain = { source: 'terrain-dem', exaggeration: TERRAIN_EXAGGERATION };
  // Com terreno, o MapLibre guarda as camadas desenhadas e só as redesenha no começo de uma transição de cor:
  // ao trocar o tema, o mapa ficava com as cores antigas até mexer nele. Sem transição, a troca é imediata
  // (a View Transition da página já faz o esmaecimento).
  style.transition = { duration: 0, delay: 0 };
}

function skyOf(sky: MapPalette['sky']): StyleSpecification['sky'] {
  return {
    'sky-color': sky.sky,
    'horizon-color': sky.horizon,
    'fog-color': sky.fog,
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.7,
    'fog-ground-blend': 0.75,
    'atmosphere-blend': 0,
  };
}

/* Nomes: texto com borda grossa na cor do fundo, como adesivo */
function labelLayers(p: Pick<MapPalette, 'label' | 'labelHalo' | 'roadLabel' | 'waterLabel'>, labels: 'visible' | 'none'): LayerSpecification[] {
  const f = fonts();
  const omt = 'omt';
  const halo = { 'text-halo-color': p.labelHalo, 'text-halo-width': 2.2 };
  return [
    {
      id: 'label-waterway',
      type: 'symbol',
      source: omt,
      'source-layer': 'waterway',
      minzoom: 12,
      filter: classIs('river', 'canal'),
      layout: { visibility: labels, 'symbol-placement': 'line', 'text-field': name, 'text-font': f.italic, 'text-size': 12, 'text-letter-spacing': 0.05 },
      paint: { 'text-color': p.waterLabel, ...halo },
    },
    {
      id: 'label-water-line',
      type: 'symbol',
      source: omt,
      'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { visibility: labels, 'symbol-placement': 'line', 'text-field': name, 'text-font': f.italic, 'text-size': 13, 'text-letter-spacing': 0.08 },
      paint: { 'text-color': p.waterLabel, ...halo },
    },
    {
      id: 'label-water-point',
      type: 'symbol',
      source: omt,
      'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { visibility: labels, 'text-field': name, 'text-font': f.italic, 'text-size': 13, 'text-max-width': 8, 'text-letter-spacing': 0.08 },
      paint: { 'text-color': p.waterLabel, ...halo },
    },
    {
      id: 'label-road',
      type: 'symbol',
      source: omt,
      'source-layer': 'transportation_name',
      minzoom: 13,
      filter: ['!', classIs('path', 'track', 'rail', 'transit', 'ferry')],
      layout: {
        visibility: labels,
        'symbol-placement': 'line',
        'text-field': name,
        'text-font': f.regular,
        'text-size': byZoom([[13, 10], [17, 13]], 1.2),
        'text-padding': 4,
      },
      paint: { 'text-color': p.roadLabel, ...halo },
    },
    {
      id: 'label-neighbourhood',
      type: 'symbol',
      source: omt,
      'source-layer': 'place',
      minzoom: 12,
      filter: classIs('neighbourhood', 'quarter', 'suburb', 'hamlet', 'locality', 'isolated_dwelling'),
      layout: {
        visibility: labels,
        'text-field': name,
        'text-font': f.bold,
        'text-size': byZoom([[12, 10], [16, 13]], 1.2),
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.12,
        'text-max-width': 7,
      },
      paint: { 'text-color': p.label, 'text-opacity': 0.82, ...halo },
    },
    {
      id: 'label-town',
      type: 'symbol',
      source: omt,
      'source-layer': 'place',
      minzoom: 7,
      filter: classIs('town', 'village'),
      layout: { visibility: labels, 'text-field': name, 'text-font': f.bold, 'text-size': byZoom([[7, 11], [14, 16]], 1.2), 'text-max-width': 8 },
      paint: { 'text-color': p.label, ...halo },
    },
    {
      id: 'label-city',
      type: 'symbol',
      source: omt,
      'source-layer': 'place',
      minzoom: 3,
      maxzoom: 14,
      filter: classIs('city'),
      layout: { visibility: labels, 'text-field': name, 'text-font': f.bold, 'text-size': byZoom([[3, 12], [12, 22]], 1.2), 'text-max-width': 8 },
      paint: { 'text-color': p.label, ...halo, 'text-halo-width': 2.6 },
    },
  ];
}

/**
 * Modo topográfico: foto de satélite em tons de verde-água, sombra do relevo, curvas de nível
 * com a altitude escrita e o terreno em 3D. Ruas só como traços finos, para não esconder a foto.
 */
function buildTopoStyle(theme: ThemeMode, settings: MapSettings): StyleSpecification {
  const t = mapPalette(theme).topo;
  const f = fonts();
  const omt = 'omt';
  const labels = settings.labels ? 'visible' : 'none';
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const contourText: SymbolLayerSpecification['layout'] = {
    'symbol-placement': 'line',
    'text-field': ['concat', ['to-string', ['get', 'ele']], ' m'],
    'text-font': f.regular,
    'text-size': 11,
    'text-letter-spacing': 0.04,
    'text-max-angle': 25,
    'text-padding': 6,
  };
  const contourPaint = { 'text-color': t.contourLabel, 'text-halo-color': t.contourHalo, 'text-halo-width': 1.3 };

  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': t.background } },
    {
      id: 'satellite',
      type: 'raster',
      source: 'satellite',
      paint: {
        'raster-saturation': t.imagery.saturation,
        'raster-contrast': t.imagery.contrast,
        'raster-hue-rotate': t.imagery.hueRotate,
        'raster-brightness-min': t.imagery.brightnessMin,
        'raster-brightness-max': t.imagery.brightnessMax,
        'raster-fade-duration': 150,
      },
    },
    // Véu de cor por cima da foto: deixa tudo no mesmo tom, como na referência.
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
    { id: 'water', type: 'fill', source: omt, 'source-layer': 'water', filter: notTunnel, paint: { 'fill-color': t.water, 'fill-opacity': t.waterOpacity } },
    {
      id: 'water-outline',
      type: 'line',
      source: omt,
      'source-layer': 'water',
      minzoom: 8,
      filter: notTunnel,
      paint: { 'line-color': t.waterLine, 'line-width': byZoom([[8, 0.5], [14, 1.2], [18, 2]]) },
    },
    {
      id: 'topo-road-major',
      type: 'line',
      source: omt,
      'source-layer': 'transportation',
      minzoom: 9,
      filter: ['all', classIs('motorway', 'trunk', 'primary', 'secondary'), notTunnel],
      layout: round,
      paint: { 'line-color': t.road, 'line-width': byZoom([[9, 0.6], [14, 1.6], [18, 4]]) },
    },
    {
      id: 'topo-road-minor',
      type: 'line',
      source: omt,
      'source-layer': 'transportation',
      minzoom: 13,
      filter: ['all', classIs('tertiary', 'minor'), notTunnel],
      layout: round,
      paint: { 'line-color': t.roadMinor, 'line-width': byZoom([[13, 0.5], [16, 1.2], [18, 2.4]]) },
    },
    /* Curvas de nível: finas a cada intervalo, mais grossas nas mestras */
    {
      id: 'contour-minor',
      type: 'line',
      source: CONTOUR_SOURCE,
      filter: ['!', ['get', 'major']],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': t.contour, 'line-width': byZoom([[10, 0.7], [16, 1.3]]) },
    },
    {
      id: 'contour-major',
      type: 'line',
      source: CONTOUR_SOURCE,
      filter: ['get', 'major'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': t.contourMajor, 'line-width': byZoom([[10, 1.1], [16, 2.1]]) },
    },
    {
      id: 'contour-label-major',
      type: 'symbol',
      source: CONTOUR_SOURCE,
      filter: ['get', 'major'],
      layout: { ...contourText, 'symbol-spacing': 260 },
      paint: contourPaint,
    },
    {
      id: 'contour-label-minor',
      type: 'symbol',
      source: CONTOUR_SOURCE,
      minzoom: 15,
      filter: ['!', ['get', 'major']],
      layout: { ...contourText, 'symbol-spacing': 360 },
      paint: { ...contourPaint, 'text-opacity': 0.85 },
    },
    ...regionOutlineLayers(t.region),
    ...labelLayers({ label: t.label, labelHalo: t.labelHalo, roadLabel: t.label, waterLabel: t.waterLabel }, labels),
  ];

  const style: StyleSpecification = {
    version: 8,
    name: `meu-plantio-${theme}-topo`,
    glyphs: MAP_SOURCES.glyphs,
    sources: {
      [omt]: { type: 'vector', url: MAP_SOURCES.vector },
      satellite: { type: 'raster', tiles: [MAP_SOURCES.satellite], tileSize: 256, maxzoom: 18, attribution: MAP_SOURCES.satelliteAttribution },
      [CONTOUR_SOURCE]: emptyGeoJson(),
      [REGION_SOURCE]: emptyGeoJson(),
    },
    layers,
  };
  addTerrain(style);
  style.sky = skyOf(t.sky);
  return style;
}

/**
 * Visão por satélite: a foto em cores reais, vista de cima, com os nomes por cima (se ligados) e o contorno da
 * região. Sem ruas nem água desenhadas: a foto já mostra tudo. A mesma foto nos dois temas; no escuro, um
 * pouco mais baixa, para não ofuscar ao lado dos painéis.
 */
function buildSatelliteStyle(theme: ThemeMode, settings: MapSettings): StyleSpecification {
  const dark = theme === 'dark';
  const labels = settings.labels ? 'visible' : 'none';
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': dark ? '#1f2a1f' : '#3f4f3a' } },
    {
      id: 'satellite',
      type: 'raster',
      source: 'satellite',
      paint: {
        'raster-saturation': 0.08,
        'raster-contrast': 0.06,
        'raster-brightness-max': dark ? 0.9 : 1,
        'raster-fade-duration': 150,
      },
    },
    ...regionOutlineLayers('#e9ffe0'),
    ...labelLayers({ label: '#ffffff', labelHalo: 'rgba(0, 0, 0, 0.72)', roadLabel: '#f4f4f0', waterLabel: '#dff4ff' }, labels),
  ];
  return {
    version: 8,
    name: `meu-plantio-${theme}-satelite`,
    glyphs: MAP_SOURCES.glyphs,
    sources: {
      omt: { type: 'vector', url: MAP_SOURCES.vector },
      satellite: { type: 'raster', tiles: [MAP_SOURCES.satellite], tileSize: 256, maxzoom: 18, attribution: MAP_SOURCES.satelliteAttribution },
      [REGION_SOURCE]: emptyGeoJson(),
    },
    layers,
  };
}

/* ---------- Árvores desenhadas (padrão de preenchimento das matas e parques) ---------- */

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: MapPalette['tree']) {
  // sombra no chão
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.2, y + r * 1.15, r * 0.95, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  // tronco
  ctx.fillStyle = c.trunk;
  ctx.fillRect(x - r * 0.16, y + r * 0.35, r * 0.32, r * 0.8);
  // copa: três bolas com contorno só por fora (traço primeiro, preenchimento por cima)
  const blobs: [number, number, number][] = [
    [x - r * 0.45, y + r * 0.12, r * 0.66],
    [x + r * 0.45, y + r * 0.12, r * 0.66],
    [x, y - r * 0.32, r * 0.74],
  ];
  const path = () => {
    ctx.beginPath();
    for (const [bx, by, br] of blobs) {
      ctx.moveTo(bx + br, by);
      ctx.arc(bx, by, br, 0, Math.PI * 2);
    }
  };
  ctx.lineWidth = r * 0.34;
  ctx.strokeStyle = c.outline;
  path();
  ctx.stroke();
  ctx.fillStyle = c.canopy;
  path();
  ctx.fill();
  // brilho
  ctx.fillStyle = c.light;
  ctx.beginPath();
  ctx.arc(x - r * 0.22, y - r * 0.48, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Ladrilho com árvores sobre a cor da mata/parque. Registrado com pixelRatio 2 (fica nítido
 * em telas densas). `dense` cobre as matas; `sparse` salpica algumas árvores nos parques.
 */
export function treePatternImage(theme: ThemeMode, density: 'dense' | 'sparse') {
  const p = mapPalette(theme);
  const size = density === 'dense' ? 72 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = density === 'dense' ? p.wood : p.park;
  ctx.fillRect(0, 0, size, size);
  const trees: [number, number, number][] =
    density === 'dense'
      ? [
          [19, 20, 11],
          [57, 14, 7],
          [52, 54, 10],
        ]
      : [
          [36, 38, 12],
          [96, 98, 10],
        ];
  for (const [x, y, r] of trees) drawTree(ctx, x, y, r, p.tree);
  return ctx.getImageData(0, 0, size, size);
}

/** Lê o id pedido pelo mapa (ex.: "trees-dense-dark") e devolve a imagem, ou null se não for nosso. */
export function patternForId(id: string) {
  const match = /^trees-(dense|sparse)-(dark|light)$/.exec(id);
  if (!match) return null;
  return treePatternImage(match[2] as ThemeMode, match[1] as 'dense' | 'sparse');
}
