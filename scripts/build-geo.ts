/**
 * Generates the original stylized Leonida layer and the alignment control
 * points. Run with: npm run geo
 *
 * Inputs:  scripts/vendor/us-states-10m.json (us-atlas, US Census, public domain)
 *          data/pairs.json (real coordinates)
 * Outputs: data/leonida.geojson (game space), data/control-points.json,
 *          and fills each pair's `game` position if missing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as turf from '@turf/turf';
import { feature } from 'topojson-client';
import { realToGame, type LngLat } from '../src/lib/geo.ts';

const root = new URL('..', import.meta.url).pathname;
const read = (p: string) => JSON.parse(readFileSync(root + p, 'utf8'));
const write = (p: string, d: unknown) => writeFileSync(root + p, JSON.stringify(d, null, 1) + '\n');

// --- Florida outline --------------------------------------------------------
const topo = read('scripts/vendor/us-states-10m.json');
const states = feature(topo, topo.objects.states) as unknown as GeoJSON.FeatureCollection;
const florida = states.features.find((f) => f.properties?.name === 'Florida') as GeoJSON.Feature<GeoJSON.MultiPolygon>;

function densify(ring: LngLat[], maxDeg = 0.03): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxDeg));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  out.push(ring[ring.length - 1]);
  return out;
}
const densifyGeom = (g: GeoJSON.Polygon | GeoJSON.MultiPolygon): GeoJSON.Polygon | GeoJSON.MultiPolygon =>
  g.type === 'Polygon'
    ? { type: 'Polygon', coordinates: g.coordinates.map((r) => densify(r as LngLat[])) }
    : { type: 'MultiPolygon', coordinates: g.coordinates.map((p) => p.map((r) => densify(r as LngLat[]))) };

const ring = (pts: LngLat[]): LngLat[] => [...pts, pts[0]];

// --- Hand-drawn real-world features (approximate) ---------------------------
const lakeO = turf.polygon([ring([[-80.95, 27.2], [-80.77, 27.15], [-80.65, 26.98], [-80.62, 26.82], [-80.72, 26.7], [-80.9, 26.68], [-81.05, 26.75], [-81.12, 26.9], [-81.05, 27.1]])]);
const bay = turf.polygon([ring([[-80.195, 25.86], [-80.185, 25.8], [-80.19, 25.77], [-80.205, 25.745], [-80.23, 25.72], [-80.26, 25.68], [-80.3, 25.6], [-80.33, 25.53], [-80.34, 25.45], [-80.3, 25.4], [-80.22, 25.45], [-80.17, 25.55], [-80.155, 25.65], [-80.16, 25.72], [-80.15, 25.765], [-80.14, 25.8], [-80.135, 25.86]])]);
const viceBeach = turf.polygon([ring([[-80.142, 25.763], [-80.128, 25.766], [-80.121, 25.79], [-80.118, 25.83], [-80.119, 25.87], [-80.127, 25.87], [-80.135, 25.83], [-80.142, 25.8], [-80.146, 25.775]])]);
const keyIsland = turf.polygon([ring([[-80.165, 25.73], [-80.15, 25.72], [-80.155, 25.67], [-80.17, 25.665], [-80.175, 25.7]])]);

const poly = (pts: LngLat[]) => turf.polygon([ring(pts)]);
const regions: Record<string, GeoJSON.Feature<GeoJSON.Polygon>> = {
  'Vice City': poly([[-80.08, 26.06], [-80.3, 26.06], [-80.44, 25.85], [-80.48, 25.6], [-80.4, 25.42], [-80.3, 25.45], [-80.22, 25.62], [-80.17, 25.75], [-80.1, 25.9]]),
  Grassrivers: poly([[-80.48, 25.95], [-80.62, 26.3], [-81.0, 26.35], [-81.38, 26.12], [-81.45, 25.85], [-81.15, 25.3], [-80.85, 25.12], [-80.5, 25.2], [-80.42, 25.45], [-80.47, 25.62]]),
  Ambrosia: poly([[-80.55, 26.95], [-80.62, 27.35], [-80.95, 27.45], [-81.3, 27.25], [-81.4, 26.85], [-81.25, 26.45], [-80.9, 26.38], [-80.6, 26.5]]),
  'Leonida Keys': poly([[-80.1, 25.32], [-80.45, 25.25], [-80.55, 25.0], [-81.0, 24.85], [-81.9, 24.7], [-82.25, 24.6], [-82.25, 24.35], [-80.1, 24.35]]),
  'Port Gellhorn': poly([[-85.95, 30.15], [-85.75, 30.45], [-85.35, 30.45], [-85.1, 30.2], [-85.25, 29.95], [-85.6, 29.95]]),
  'Mount Kalaga': poly([[-84.2, 30.62], [-83.4, 30.66], [-82.95, 30.45], [-83.1, 30.15], [-83.6, 30.05], [-84.1, 30.2]]),
};

const roads: Record<string, LngLat[]> = {
  'Coastal interstate': [[-80.2, 25.76], [-80.15, 26.12], [-80.09, 26.7], [-80.32, 27.4], [-80.6, 28.05], [-80.95, 28.8], [-81.15, 29.3], [-81.45, 29.9], [-81.66, 30.33], [-81.72, 30.7]],
  'Overseas highway': [[-80.47, 25.45], [-80.4, 25.2], [-80.65, 24.93], [-81.0, 24.73], [-81.4, 24.67], [-81.78, 24.56]],
  'Swamp trail': [[-80.25, 25.765], [-80.85, 25.76], [-81.35, 25.9], [-81.78, 26.15]],
  'Gulf interstate': [[-80.2, 26.12], [-80.85, 26.15], [-81.75, 26.15], [-81.85, 26.55], [-82.2, 27.0], [-82.45, 27.95], [-82.3, 28.7], [-82.2, 29.65], [-82.6, 30.25], [-82.95, 31.0]],
  'Northern interstate': [[-81.66, 30.33], [-82.6, 30.25], [-83.8, 30.45], [-84.28, 30.44], [-85.2, 30.7], [-86.5, 30.65], [-87.25, 30.48]],
};

// --- Build game-space layer --------------------------------------------------
function gameGeom<T extends GeoJSON.Geometry>(g: T): T {
  const c = turf.clone(g as unknown as GeoJSON.Feature) as unknown as T;
  turf.coordEach(c as unknown as GeoJSON.Geometry, (coord) => {
    const [x, y] = realToGame([coord[0], coord[1]]);
    coord[0] = x;
    coord[1] = y;
  });
  return c;
}

const features: GeoJSON.Feature[] = [];
const add = (kind: string, name: string, g: GeoJSON.Geometry, extra: Record<string, unknown> = {}) =>
  features.push({ type: 'Feature', properties: { kind, name, ...extra }, geometry: gameGeom(g) });

const land = densifyGeom(florida.geometry);
add('land', 'Leonida', land);
for (const [name, b] of Object.entries(regions)) {
  const clip = turf.intersect(turf.featureCollection([florida as GeoJSON.Feature<GeoJSON.MultiPolygon>, b]));
  if (clip) add('region', name, densifyGeom(clip.geometry), { region: name });
}
add('water', 'Lake Ambrosia', densifyGeom(lakeO.geometry));
add('water', 'Vice Bay', densifyGeom(bay.geometry, ));
add('land', 'Vice Beach', densifyGeom(viceBeach.geometry), { island: true });
add('land', 'Key island', densifyGeom(keyIsland.geometry), { island: true });
for (const [name, line] of Object.entries(roads)) add('road', name, { type: 'LineString', coordinates: densify(line, 0.05) });

write('data/leonida.geojson', { type: 'FeatureCollection', features });

// --- Pair game positions -----------------------------------------------------
type Pair = { id: string; real: LngLat; game?: [number, number]; offMap?: boolean };
const pairs: Pair[] = read('data/pairs.json');
const KALAGA_GAME_ANCHOR: LngLat = [-83.6, 30.42]; // fictional highlands placed in north Leonida
for (const p of pairs) {
  if (!p.game) p.game = realToGame(p.offMap ? KALAGA_GAME_ANCHOR : p.real);
}
writeFileSync(root + 'data/pairs.json', '[\n' + pairs.map((p) => '  ' + JSON.stringify(p)).join(',\n') + '\n]\n');

// --- Control points ------------------------------------------------------------
const cps: { game: [number, number]; real: LngLat }[] = [];
const seen = new Set<string>();
const push = (real: LngLat) => {
  const game = realToGame(real);
  const key = game.map((n) => n.toFixed(2)).join(',');
  if (seen.has(key)) return;
  seen.add(key);
  cps.push({ game, real: [+real[0].toFixed(5), +real[1].toFixed(5)] });
};
// A regular grid over the whole state (plus a margin of sea) ...
for (let lng = -88; lng <= -79.6; lng += 0.4) for (let lat = 24.2; lat <= 31.2; lat += 0.4) push([lng, lat]);
// ... a finer grid over the metro, so the enlarged city warps smoothly ...
for (let lng = -80.5; lng <= -80.0; lng += 0.05) for (let lat = 25.4; lat <= 26.1; lat += 0.05) push([lng, lat]);
// ... and every pair as an exact anchor.
for (const p of pairs) if (!p.offMap) push(p.real);
write('data/control-points.json', cps);

console.log(`leonida: ${features.length} features, control points: ${cps.length}, pairs: ${pairs.length}`);
