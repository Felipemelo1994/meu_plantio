import type { StyleSpecification } from '@maplibre/maplibre-react-native';

/**
 * Mapa escuro esverdeado do app (MapLibre), no mesmo tom do estilo antigo do Google Maps. Os dados vêm do
 * OpenFreeMap (gratuito, sem chave nem conta), o mesmo servidor de mapas da versão web.
 */
const TILES = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

const C = {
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
};

const MINOR = ['minor', 'service', 'track'];
const MAJOR = ['primary', 'secondary', 'tertiary', 'trunk'];

export const MAP_STYLE: StyleSpecification = {
  version: 8,
  glyphs: GLYPHS,
  sources: { omt: { type: 'vector', url: TILES } },
  layers: [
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
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': C.water } },
    {
      id: 'waterway',
      type: 'line',
      source: 'omt',
      'source-layer': 'waterway',
      paint: { 'line-color': C.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 16, 3] },
    },
    {
      id: 'building',
      type: 'fill',
      source: 'omt',
      'source-layer': 'building',
      minzoom: 14,
      paint: { 'fill-color': C.building, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 0.9] },
    },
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
      paint: { 'line-color': C.roadCasing, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 1.5, 18, 22] },
    },
    {
      id: 'road-minor',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', MINOR]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': C.road, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 0.6, 18, 16] },
    },
    {
      id: 'road-major',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', MAJOR]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': C.road, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 8, 0.6, 18, 20] },
    },
    {
      id: 'road-motorway',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'motorway'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': C.highway, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 6, 0.8, 18, 24] },
    },
    {
      id: 'water-name',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'water_name',
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12 },
      paint: { 'text-color': C.waterLabel, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.2 },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'transportation_name',
      minzoom: 14,
      layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11 },
      paint: { 'text-color': C.roadLabel, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.2 },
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
      paint: { 'text-color': C.label, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.4 },
    },
    {
      id: 'place-major',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'state']]],
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 16] },
      paint: { 'text-color': C.label, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.6 },
    },
  ],
};
