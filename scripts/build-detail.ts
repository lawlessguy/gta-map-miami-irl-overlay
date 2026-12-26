/**
 * Builds the detailed Leonida layer (streets, water, parks, sand, airports,
 * buildings) used where the game layout is shown in its own geometry: the
 * Split view and the "True scale" overlay. Source: OpenStreetMap data via
 * OpenFreeMap vector tiles (ODbL), run through the Leonida projection.
 *
 * Run with: npm run detail   ->  public/leonida-detail.json
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { VectorTile } from '@mapbox/vector-tile';
import Protobuf from 'pbf';
import * as turf from '@turf/turf';
import { readFileSync } from 'node:fs';
import { realToGame } from '../src/lib/geo.ts';

const TILEJSON = 'https://tiles.openfreemap.org/planet';
const root = fileURLToPath(new URL('..', import.meta.url));
// Leonida's land mask (game space): statewide features outside it are dropped.
const MASK = (JSON.parse(readFileSync(root + 'data/leonida.geojson', 'utf8')) as GeoJSON.FeatureCollection).features.find(
  (f) => f.properties?.kind === 'mask',
) as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>;

type BBox = [number, number, number, number];
interface Zone {
  name: string;
  z: number;
  bbox: BBox;
  /** Simplification tolerance in game units, after projection. */
  tolerance: number;
  /** Longest straight segment (degrees) before projection bends it. */
  step: number;
  /** Areas covered by a more detailed zone: skip features inside them. */
  skip?: BBox[];
  keep: (layer: string, p: Record<string, unknown>, type: string) => string | null;
}

const ROAD_RANK: Record<string, number> = { motorway: 1, trunk: 2, primary: 3, secondary: 4, tertiary: 5, minor: 6, service: 7 };

function roadKind(p: Record<string, unknown>, maxRank: number): string | null {
  const c = String(p.class ?? '');
  if (c === 'rail' || c === 'transit') return maxRank >= 6 ? 'rail' : null;
  const r = ROAD_RANK[c];
  if (!r || r > maxRank) return null;
  if (p.brunnel === 'tunnel') return null;
  return 'road-' + c;
}

function common(layer: string, p: Record<string, unknown>, type: string, detail: 'core' | 'metro' | 'state'): string | null {
  const poly = type === 'Polygon' || type === 'MultiPolygon';
  const line = type === 'LineString' || type === 'MultiLineString';
  if (layer === 'water' && poly && p.class !== 'swimming_pool' && (p.class !== 'ocean' || detail !== 'state')) return 'water';
  if (layer === 'waterway' && line && detail !== 'state') return 'waterway';
  if (layer === 'park' && poly) return 'park';
  if (layer === 'landcover' && poly) {
    if (p.class === 'sand') return 'sand';
    if (detail === 'core' && (p.class === 'grass' || p.class === 'wood')) return 'park';
    if (p.class === 'wetland') return 'wetland';
  }
  if (layer === 'landuse' && poly && detail !== 'state') {
    if (p.class === 'stadium' || p.class === 'pitch') return 'park';
    if (detail === 'core' && (p.class === 'commercial' || p.class === 'retail' || p.class === 'industrial')) return 'urban';
  }
  if (layer === 'aeroway' && detail !== 'state') {
    if (poly) return 'airport';
    if (line && (p.class === 'runway' || p.class === 'taxiway')) return 'runway';
  }
  if (layer === 'transportation' && line) return roadKind(p, detail === 'core' ? 6 : detail === 'metro' ? 5 : 3);
  if (layer === 'building' && poly && detail === 'core') return 'building';
  return null;
}

// Downtown + Brickell, South Beach, Wynwood.
const BUILDING_AREAS: BBox[] = [
  [-80.205, 25.75, -80.183, 25.8],
  [-80.146, 25.765, -80.122, 25.815],
  [-80.205, 25.795, -80.19, 25.808],
];

const KEYS: BBox = [-82.1, 24.4, -80.2, 25.35];
const METRO: BBox = [-80.55, 25.35, -80.0, 26.15];
const CORE: BBox = [-80.33, 25.69, -80.115, 25.875];
const inside = (b: BBox, x0: number, y0: number, x1: number, y1: number) => x0 >= b[0] && x1 <= b[2] && y0 >= b[1] && y1 <= b[3];

function densifyLine(line: number[][], step: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  out.push(line[line.length - 1]);
  return out;
}

function densify(g: GeoJSON.Geometry, step: number): GeoJSON.Geometry {
  switch (g.type) {
    case 'LineString':
      return { ...g, coordinates: densifyLine(g.coordinates, step) };
    case 'MultiLineString':
    case 'Polygon':
      return { ...g, coordinates: g.coordinates.map((l) => densifyLine(l, step)) } as GeoJSON.Geometry;
    case 'MultiPolygon':
      return { ...g, coordinates: g.coordinates.map((p) => p.map((l) => densifyLine(l, step))) };
    default:
      return g;
  }
}

const ZONES: Zone[] = [
  { name: 'state', z: 8, bbox: [-87.7, 24.3, -79.8, 31.1], tolerance: 0.4, step: 0.02, skip: [METRO, KEYS], keep: (l, p, t) => common(l, p, t, 'state') },
  { name: 'keys', z: 11, bbox: KEYS, tolerance: 0.1, step: 0.005, keep: (l, p, t) => common(l, p, t, 'metro') },
  { name: 'metro', z: 12, bbox: METRO, tolerance: 0.06, step: 0.003, skip: [CORE], keep: (l, p, t) => common(l, p, t, 'metro') },
  { name: 'core', z: 14, bbox: CORE, tolerance: 0.01, step: 0.0008, keep: (l, p, t) => common(l, p, t, 'core') },
];

const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) =>
  Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);

async function fetchTile(tpl: string, z: number, x: number, y: number): Promise<VectorTile | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(tpl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
      if (r.status === 204 || r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return new VectorTile(new Protobuf(new Uint8Array(await r.arrayBuffer())));
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((res) => setTimeout(res, 500 * (attempt + 1)));
    }
  }
  return null;
}



async function main() {
  const tpl: string = (await (await fetch(TILEJSON)).json()).tiles[0];
  // Merge everything of one kind into a single multi-geometry: far smaller JSON.
  const lines = new Map<string, number[][][]>();
  const polys = new Map<string, number[][][][]>();
  const add = (kind: string, g: GeoJSON.Geometry) => {
    if (g.type === 'LineString') push(lines, kind, [g.coordinates]);
    else if (g.type === 'MultiLineString') push(lines, kind, g.coordinates);
    else if (g.type === 'Polygon') push(polys, kind, [g.coordinates]);
    else if (g.type === 'MultiPolygon') push(polys, kind, g.coordinates);
  };
  for (const zone of ZONES) {
    const [w, s, e, n] = zone.bbox;
    const tiles: [number, number][] = [];
    for (let x = lon2x(w, zone.z); x <= lon2x(e, zone.z); x++)
      for (let y = lat2y(n, zone.z); y <= lat2y(s, zone.z); y++) tiles.push([x, y]);
    let count = 0;
    // A few tiles at a time, to be gentle on the tile server.
    for (let i = 0; i < tiles.length; i += 6) {
      const batch = await Promise.all(tiles.slice(i, i + 6).map(([x, y]) => fetchTile(tpl, zone.z, x, y).then((t) => ({ t, x, y }))));
      for (const { t, x, y } of batch) {
        if (!t) continue;
        for (const [name, layer] of Object.entries(t.layers)) {
          for (let k = 0; k < layer.length; k++) {
            const vf = layer.feature(k);
            const f = vf.toGeoJSON(x, y, zone.z) as GeoJSON.Feature;
            const kind = zone.keep(name, vf.properties as Record<string, unknown>, f.geometry.type);
            if (!kind) continue;
            // Only keep what lies inside the zone (tiles overhang its edges).
            const [bw, bs, be, bn] = turf.bbox(f);
            if (be < w || bw > e || bn < s || bs > n) continue;
            if (zone.skip?.some((b) => inside(b, bw, bs, be, bn))) continue;
            // Buildings only where the skyline matters, and not the tiny ones.
            if (kind === 'building') {
              const cx = (bw + be) / 2;
              const cy = (bs + bn) / 2;
              if (!BUILDING_AREAS.some(([a, b, c, d]) => cx >= a && cx <= c && cy >= b && cy <= d)) continue;
              if (turf.area(f) < 600) continue;
            }
            // Densify, project into game space, then simplify there, so long
            // straight segments follow the projection's curve.
            let g = densify(f.geometry, zone.step);
            turf.coordEach(g, (c) => {
              const [gx, gy] = realToGame([c[0], c[1]]);
              c[0] = gx;
              c[1] = gy;
            });
            try {
              g = turf.simplify(g, { tolerance: zone.tolerance, highQuality: false, mutate: true });
            } catch {
              /* keep as is */
            }
            if (zone.name === 'state') {
              const [x0, y0, x1, y1] = turf.bbox(g);
              if (!turf.booleanPointInPolygon([(x0 + x1) / 2, (y0 + y1) / 2], MASK)) continue;
            }
            const scale = zone.name === 'core' ? 100 : 10;
            turf.coordEach(g, (c) => {
              c[0] = Math.round(c[0] * scale) / scale;
              c[1] = Math.round(c[1] * scale) / scale;
            });
            add(kind, g);
            count++;
          }
        }
      }
    }
    console.log(`${zone.name}: ${tiles.length} tiles, ${count} features`);
  }
  const out: GeoJSON.Feature[] = [];
  for (const [kind, c] of polys) out.push({ type: 'Feature', properties: { kind }, geometry: { type: 'MultiPolygon', coordinates: c } });
  for (const [kind, c] of lines) out.push({ type: 'Feature', properties: { kind }, geometry: { type: 'MultiLineString', coordinates: c } });
  // Draw order: area fills first, then lines from small to big roads.
  const order = ['wetland', 'park', 'sand', 'urban', 'airport', 'water', 'waterway', 'runway', 'building', 'rail',
    'road-service', 'road-minor', 'road-tertiary', 'road-secondary', 'road-primary', 'road-trunk', 'road-motorway'];
  out.sort((a, b) => order.indexOf(String(a.properties!.kind)) - order.indexOf(String(b.properties!.kind)));
  const json = JSON.stringify({ type: 'FeatureCollection', features: out });
  writeFileSync(root + 'public/leonida-detail.json', json);
  console.log(`wrote ${out.length} features, ${(json.length / 1e6).toFixed(1)} MB`);
}

function push<T>(m: Map<string, T[]>, k: string, items: T[]) {
  const a = m.get(k);
  if (a) for (const i of items) a.push(i);
  else m.set(k, [...items]);
}

main();
