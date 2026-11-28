import type { Map as MLMap, StyleSpecification, ExpressionSpecification } from 'maplibre-gl';
import { REGION_COLORS } from '../data';
import type { LayerKey, Theme } from '../state';

export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const FONT = ['Noto Sans Bold'];
export const FONT_REG = ['Noto Sans Regular'];

export const realStyle = (theme: Theme) =>
  `https://tiles.openfreemap.org/styles/${theme === 'dark' ? 'dark' : 'positron'}`;

export const PALETTE = {
  dark: { sea: '#0a0f24', land: '#1d1236', coast: '#ff3fa4', road: '#ffd166', water: '#0b2f52', label: '#ffffff', halo: '#120a24' },
  light: { sea: '#cfeefc', land: '#fff1e0', coast: '#e0217f', road: '#e09a00', water: '#9fd8f5', label: '#2b1640', halo: '#ffffff' },
};

export const GAME_PIN = '#ff3fa4';
export const REAL_PIN = '#25d9ff';
export const LINE = '#ffd166';

export function blankStyle(theme: Theme): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {},
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': PALETTE[theme].sea } }],
  };
}

const regionColor: ExpressionSpecification = [
  'match',
  ['get', 'region'],
  ...Object.entries(REGION_COLORS).flat(),
  '#888888',
] as unknown as ExpressionSpecification;

/** Which of our layer ids each toggle controls. */
export const LAYER_GROUPS: Record<Exclude<LayerKey, 'base'>, string[]> = {
  leonida: ['x-land', 'x-water', 'x-coast'],
  regions: ['x-regions', 'x-regions-line'],
  roads: ['x-roads', 'x-roads-glow'],
  labels: ['x-region-labels', 'x-game-pin-labels', 'x-real-pin-labels'],
  gamePins: ['x-game-pins', 'x-game-pins-halo', 'x-game-pin-labels'],
  realPins: ['x-real-pins', 'x-real-pins-halo', 'x-real-pin-labels'],
  lines: ['x-lines', 'x-lines-glow'],
};

const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function ensureSource(map: MLMap, id: string) {
  if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: empty, promoteId: 'id' });
}

export function setData(map: MLMap, id: string, data: GeoJSON.FeatureCollection) {
  const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
  src?.setData(data);
}

/** Adds the Leonida drawing (land, regions, water, coast, roads, labels). */
export function addLeonidaLayers(map: MLMap, theme: Theme) {
  const c = PALETTE[theme];
  ensureSource(map, 'leonida');
  ensureSource(map, 'region-labels');
  const isLand: ExpressionSpecification = ['==', ['get', 'kind'], 'land'];
  map.addLayer({ id: 'x-land', type: 'fill', source: 'leonida', filter: isLand, paint: { 'fill-color': c.land, 'fill-opacity': 1 } });
  map.addLayer({
    id: 'x-regions',
    type: 'fill',
    source: 'leonida',
    filter: ['==', ['get', 'kind'], 'region'],
    paint: { 'fill-color': regionColor, 'fill-opacity': theme === 'dark' ? 0.28 : 0.32 },
  });
  map.addLayer({
    id: 'x-regions-line',
    type: 'line',
    source: 'leonida',
    filter: ['==', ['get', 'kind'], 'region'],
    paint: { 'line-color': regionColor, 'line-width': 1, 'line-dasharray': [2, 2], 'line-opacity': 0.8 },
  });
  map.addLayer({ id: 'x-water', type: 'fill', source: 'leonida', filter: ['==', ['get', 'kind'], 'water'], paint: { 'fill-color': c.water } });
  map.addLayer({
    id: 'x-coast',
    type: 'line',
    source: 'leonida',
    filter: ['in', ['get', 'kind'], ['literal', ['land', 'water']]],
    paint: { 'line-color': c.coast, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.2, 12, 2.5], 'line-blur': 0.3 },
  });
  map.addLayer({
    id: 'x-roads-glow',
    type: 'line',
    source: 'leonida',
    filter: ['==', ['get', 'kind'], 'road'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': c.road, 'line-width': 6, 'line-opacity': 0.18, 'line-blur': 3 },
  });
  map.addLayer({
    id: 'x-roads',
    type: 'line',
    source: 'leonida',
    filter: ['==', ['get', 'kind'], 'road'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': c.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1, 12, 3] },
  });
  map.addLayer({
    id: 'x-region-labels',
    type: 'symbol',
    source: 'region-labels',
    layout: {
      'text-field': ['get', 'name'],
      'text-font': FONT,
      'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 9, 16],
      'text-letter-spacing': 0.2,
      'text-allow-overlap': false,
      'text-offset': [0, -1.6],
      'text-anchor': 'bottom',
    },
    paint: { 'text-color': regionColor, 'text-halo-color': c.halo, 'text-halo-width': 2 },
  });
}

/** Pins for one side ('game' or 'real'), plus their labels. */
export function addPinLayers(map: MLMap, kind: 'game' | 'real', theme: Theme) {
  const src = kind === 'game' ? 'game-pins' : 'real-pins';
  const color = kind === 'game' ? GAME_PIN : REAL_PIN;
  const c = PALETTE[theme];
  ensureSource(map, src);
  const active: ExpressionSpecification = [
    'any',
    ['boolean', ['feature-state', 'selected'], false],
    ['boolean', ['feature-state', 'hover'], false],
  ];
  map.addLayer({
    id: `x-${kind}-pins-halo`,
    type: 'circle',
    source: src,
    paint: {
      'circle-color': color,
      'circle-radius': ['case', active, 18, ['get', 'isRegion'], 12, 0],
      'circle-opacity': ['case', active, 0.35, 0.15],
      'circle-blur': 0.6,
    },
  });
  map.addLayer({
    id: `x-${kind}-pins`,
    type: 'circle',
    source: src,
    paint: {
      'circle-color': kind === 'game' ? color : 'rgba(0,0,0,0)',
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        6,
        ['case', active, kind === 'real' ? 11 : 8, ['get', 'isRegion'], kind === 'real' ? 10 : 6, kind === 'real' ? 6 : 3.5],
        13,
        ['case', active, kind === 'real' ? 14 : 10, ['get', 'isRegion'], kind === 'real' ? 12 : 8, kind === 'real' ? 10 : 6],
      ],
      'circle-stroke-color': kind === 'game' ? '#ffffff' : color,
      'circle-stroke-width': kind === 'game' ? 1.5 : ['case', ['==', ['get', 'confidence'], 'low'], 2, 3],
      'circle-opacity': ['match', ['get', 'confidence'], 'low', 0.7, 1],
    },
  });
  map.addLayer({
    id: `x-${kind}-pin-labels`,
    type: 'symbol',
    source: src,
    minzoom: 11,
    layout: {
      'text-field': ['get', kind === 'game' ? 'gameName' : 'realName'],
      'text-font': FONT_REG,
      'text-size': 12,
      'text-offset': [0, 1.2],
      'text-anchor': 'top',
      'text-max-width': 10,
      'text-optional': true,
    },
    paint: { 'text-color': kind === 'game' ? '#ffd1ea' : theme === 'dark' ? '#c9f6ff' : '#05647a', 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
  });
}

export function addLineLayers(map: MLMap) {
  ensureSource(map, 'lines');
  const active: ExpressionSpecification = [
    'any',
    ['boolean', ['feature-state', 'selected'], false],
    ['boolean', ['feature-state', 'hover'], false],
  ];
  map.addLayer({
    id: 'x-lines-glow',
    type: 'line',
    source: 'lines',
    paint: { 'line-color': LINE, 'line-width': ['case', active, 10, 0], 'line-opacity': 0.25, 'line-blur': 4 },
  });
  map.addLayer({
    id: 'x-lines',
    type: 'line',
    source: 'lines',
    layout: { 'line-cap': 'round' },
    paint: {
      'line-color': LINE,
      'line-width': ['case', active, 3, 1.4],
      'line-opacity': ['case', active, 1, 0.65],
      'line-dasharray': [2, 1.5],
    },
  });
}

/** Show or hide the base map's own layers (everything that is not ours). */
export function setBaseVisible(map: MLMap, visible: boolean) {
  for (const l of map.getStyle().layers ?? []) {
    if (l.id.startsWith('x-') || l.id === 'background') continue;
    map.setLayoutProperty(l.id, 'visibility', visible ? 'visible' : 'none');
  }
}

export function setGroupVisible(map: MLMap, ids: string[], visible: boolean) {
  for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
}

export function setLeonidaOpacity(map: MLMap, opacity: number, fade = true) {
  // Fills fade out at street level so the real map stays readable underneath.
  const byZoom = (o: number) => (!fade ? o : ['interpolate', ['linear'], ['zoom'], 8, o, 12, o * 0.3, 15, o * 0.15]);
  const set = (id: string, prop: string, v: unknown) => map.getLayer(id) && map.setPaintProperty(id, prop as never, v as never);
  set('x-land', 'fill-opacity', byZoom(opacity * 0.75));
  set('x-water', 'fill-opacity', byZoom(opacity));
  set('x-regions', 'fill-opacity', byZoom(opacity * 0.35));
  set('x-regions-line', 'line-opacity', opacity);
  set('x-coast', 'line-opacity', Math.min(1, opacity * 1.2));
  set('x-roads', 'line-opacity', opacity);
  set('x-roads-glow', 'line-opacity', opacity * 0.2);
}
