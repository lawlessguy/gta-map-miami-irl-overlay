import type { ExpressionSpecification, LayerSpecification, Map as MLMap } from 'maplibre-gl';
import type { Theme } from '../state';

/**
 * The "Leonida atlas" look: an original game-map style (flat colours, bold
 * road hierarchy, no real street names) applied to OpenStreetMap geometry.
 * It is drawn from two kinds of source:
 *  - 'tiles':  OpenFreeMap vector tiles, used wherever Leonida lines up with
 *              real geography (Matched overlay, Swipe), so detail holds at
 *              every zoom;
 *  - 'detail': the pre-projected GeoJSON from scripts/build-detail.ts, used
 *              where the game layout has its own geometry (Split, True scale).
 */
export const GAME_MAP = {
  dark: {
    sea: '#25608f',
    water: '#25608f',
    land: '#2a2e35',
    urban: '#30353d',
    park: '#34513a',
    wetland: '#2f4637',
    sand: '#a8956a',
    airport: '#363b44',
    runway: '#868c95',
    building: '#454b55',
    buildingLine: '#5b626d',
    rail: '#7a6a96',
    motorway: '#f3c14b',
    trunk: '#f1f1ee',
    primary: '#dcdcd8',
    secondary: '#c3c5c8',
    tertiary: '#a6aab0',
    minor: '#80858d',
    service: '#646971',
  },
  light: {
    sea: '#8cc2e6',
    water: '#8cc2e6',
    land: '#ece6da',
    urban: '#e3dccd',
    park: '#bcd6a4',
    wetland: '#c9dcc0',
    sand: '#f0dfb0',
    airport: '#ddd7cb',
    runway: '#b3ada2',
    building: '#d4ccbd',
    buildingLine: '#c2b9a8',
    rail: '#9a8ab8',
    motorway: '#f0a92b',
    trunk: '#ffffff',
    primary: '#ffffff',
    secondary: '#ffffff',
    tertiary: '#fbfaf7',
    minor: '#f7f5f0',
    service: '#f2efe8',
  },
};

type Kind =
  | 'wetland'
  | 'park'
  | 'sand'
  | 'urban'
  | 'airport'
  | 'water'
  | 'waterway'
  | 'runway'
  | 'building'
  | 'rail'
  | `road-${'service' | 'minor' | 'tertiary' | 'secondary' | 'primary' | 'trunk' | 'motorway'}`;

interface Spec {
  kind: Kind;
  type: 'fill' | 'line';
  tile: { layer: string; filter?: ExpressionSpecification; minzoom?: number };
  paint: (c: (typeof GAME_MAP)['dark']) => Record<string, unknown>;
}

const cls = (...v: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', v]];
const lineW = (base: number): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.6],
  ['zoom'],
  6,
  base * 0.25,
  10,
  base * 0.7,
  14,
  base * 2.4,
  18,
  base * 9,
];
const road = (c: 'service' | 'minor' | 'tertiary' | 'secondary' | 'primary' | 'trunk' | 'motorway', w: number, minzoom = 0): Spec => ({
  kind: `road-${c}`,
  type: 'line',
  tile: { layer: 'transportation', filter: ['all', cls(c), ['!=', ['get', 'brunnel'], 'tunnel']], minzoom },
  paint: (p) => ({ 'line-color': p[c], 'line-width': lineW(w) }),
});

const SPECS: Spec[] = [
  { kind: 'wetland', type: 'fill', tile: { layer: 'landcover', filter: cls('wetland') }, paint: (p) => ({ 'fill-color': p.wetland }) },
  { kind: 'urban', type: 'fill', tile: { layer: 'landuse', filter: cls('commercial', 'retail', 'industrial'), minzoom: 11 }, paint: (p) => ({ 'fill-color': p.urban }) },
  { kind: 'park', type: 'fill', tile: { layer: 'park' }, paint: (p) => ({ 'fill-color': p.park }) },
  { kind: 'park', type: 'fill', tile: { layer: 'landcover', filter: cls('grass', 'wood'), minzoom: 10 }, paint: (p) => ({ 'fill-color': p.park }) },
  { kind: 'sand', type: 'fill', tile: { layer: 'landcover', filter: cls('sand') }, paint: (p) => ({ 'fill-color': p.sand }) },
  { kind: 'airport', type: 'fill', tile: { layer: 'aeroway', filter: ['==', ['geometry-type'], 'Polygon'] }, paint: (p) => ({ 'fill-color': p.airport }) },
  { kind: 'water', type: 'fill', tile: { layer: 'water' }, paint: (p) => ({ 'fill-color': p.water }) },
  {
    kind: 'waterway',
    type: 'line',
    tile: { layer: 'waterway', minzoom: 9 },
    paint: (p) => ({ 'line-color': p.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 15, 4] }),
  },
  {
    kind: 'runway',
    type: 'line',
    tile: { layer: 'aeroway', filter: cls('runway', 'taxiway') },
    paint: (p) => ({ 'line-color': p.runway, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 10, 1, 15, 18] }),
  },
  {
    kind: 'building',
    type: 'fill',
    tile: { layer: 'building', minzoom: 13 },
    paint: (p) => ({ 'fill-color': p.building, 'fill-outline-color': p.buildingLine }),
  },
  {
    kind: 'rail',
    type: 'line',
    tile: { layer: 'transportation', filter: cls('rail', 'transit'), minzoom: 11 },
    paint: (p) => ({ 'line-color': p.rail, 'line-width': 1.2, 'line-dasharray': [3, 2] }),
  },
  road('service', 0.6, 14),
  road('minor', 1, 12),
  road('tertiary', 1.5, 10),
  road('secondary', 2, 9),
  road('primary', 2.6, 7),
  road('trunk', 3, 6),
  road('motorway', 3.4, 5),
];

export const GAME_LAYER_IDS = SPECS.map((s, i) => `x-gm-${i}-${s.kind}`);
export const GAME_ROAD_IDS = GAME_LAYER_IDS.filter((id) => id.includes('-road-') || id.endsWith('-rail'));
export const GAME_FILL_IDS = GAME_LAYER_IDS.filter((id) => !GAME_ROAD_IDS.includes(id));

const TILES_URL = 'https://tiles.openfreemap.org/planet';

/** Adds the game-map layers, reading from vector tiles or the detail GeoJSON. */
export function addGameMapLayers(
  map: MLMap,
  theme: Theme,
  from: 'tiles' | 'detail',
  beforeId?: string,
) {
  const p = GAME_MAP[theme];
  let source = 'leonida-detail';
  if (from === 'tiles') {
    source = map.getSource('openmaptiles') ? 'openmaptiles' : 'leonida-tiles';
    if (!map.getSource(source)) map.addSource(source, { type: 'vector', url: TILES_URL });
  } else if (!map.getSource(source)) {
    map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.2 });
  }
  SPECS.forEach((s, i) => {
    const layer = {
      id: GAME_LAYER_IDS[i],
      type: s.type,
      source,
      paint: s.paint(p),
      ...(from === 'tiles'
        ? {
            'source-layer': s.tile.layer,
            ...tileFilter(s),
            ...(s.tile.minzoom ? { minzoom: s.tile.minzoom } : {}),
          }
        : { filter: ['==', ['get', 'kind'], s.kind] }),
      ...(s.type === 'line' ? { layout: { 'line-cap': 'round', 'line-join': 'round' } } : {}),
    } as LayerSpecification;
    // The detail file carries park/water once per kind; skip the duplicate spec.
    if (from === 'detail' && SPECS.findIndex((o) => o.kind === s.kind) !== i) return;
    map.addLayer(layer, beforeId);
  });
}

/** Tile filter for a spec. */
function tileFilter(s: Spec) {
  return s.tile.filter ? { filter: s.tile.filter } : {};
}

/** Opacity for the game-map layers (fills and lines). */
export function setGameMapOpacity(map: MLMap, opacity: number) {
  SPECS.forEach((s, i) => {
    const id = GAME_LAYER_IDS[i];
    if (!map.getLayer(id)) return;
    map.setPaintProperty(id, s.type === 'fill' ? 'fill-opacity' : 'line-opacity', opacity);
  });
}

// ---------------------------------------------------------------------------
// Detail GeoJSON (loaded on demand: ~1.5 MB compressed)
// ---------------------------------------------------------------------------
let detailPromise: Promise<GeoJSON.FeatureCollection> | null = null;
export function loadDetail(): Promise<GeoJSON.FeatureCollection> {
  if (!detailPromise) {
    detailPromise = fetch(`${import.meta.env.BASE_URL}leonida-detail.json`)
      .then((r) => {
        if (!r.ok) throw new Error('detail ' + r.status);
        return r.json();
      })
      .catch((e) => {
        detailPromise = null;
        throw e;
      });
  }
  return detailPromise;
}
