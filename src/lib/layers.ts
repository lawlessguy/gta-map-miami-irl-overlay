import { CONTROL_POINTS, LEONIDA, PAIRS, type Pair } from '../data';
import { loadDetail } from './gameStyle';
import {
  buildWarp,
  fitSimilarity,
  gameToPseudo,
  transformCollection,
  type LngLat,
  type Transform,
  type XY,
} from './geo';

export type Fit = 'matched' | 'rough';

// Matched: piecewise warp through every control point (pairs line up exactly).
// Rough: one uniform scale + rotation fitted to the whole state, which shows
// how Leonida's condensed layout differs from real Florida.
const shapeCps = CONTROL_POINTS.filter((c) => !PAIRS.some((p) => p.real[0] === c.real[0] && p.real[1] === c.real[1]));
export const TRANSFORMS: Record<Fit, Transform> = {
  matched: buildWarp(CONTROL_POINTS),
  rough: fitSimilarity(shapeCps),
};

const cache = new Map<string, GeoJSON.FeatureCollection>();
function memo(key: string, make: () => GeoJSON.FeatureCollection) {
  let v = cache.get(key);
  if (!v) {
    v = make();
    cache.set(key, v);
  }
  return v;
}

/** The Leonida drawing placed on the real map. */
export function leonidaOnReal(fit: Fit) {
  return memo('leonida-' + fit, () => {
    const fc = transformCollection(LEONIDA, (p) => TRANSFORMS[fit](p as XY));
    // Land for the tile-drawn game map: the game style covers the whole view.
    fc.features.push({
      type: 'Feature',
      properties: { kind: 'world' },
      geometry: { type: 'Polygon', coordinates: [[[-179, -85], [179, -85], [179, 85], [-179, 85], [-179, -85]]] },
    });
    return fc;
  });
}

/** The Leonida drawing in its own (game) space. */
export function leonidaInGameSpace() {
  return memo('leonida-game', () => transformCollection(LEONIDA, (p) => gameToPseudo(p as XY)));
}

const props = (p: Pair) => ({
  id: p.id,
  gameName: p.gameName,
  realName: p.realName,
  category: p.category,
  region: p.region,
  confidence: p.confidence,
  isRegion: p.category === 'region',
});

const point = (coords: LngLat, p: Pair): GeoJSON.Feature<GeoJSON.Point> => ({
  type: 'Feature',
  id: PAIRS.indexOf(p),
  properties: props(p),
  geometry: { type: 'Point', coordinates: coords },
});

export function gamePinPosition(p: Pair, fit: Fit): LngLat {
  return TRANSFORMS[fit](p.game);
}

export function realPins(pairs: Pair[]): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: pairs.map((p) => point(p.real, p)) };
}

export function gamePinsOnReal(pairs: Pair[], fit: Fit): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: pairs.map((p) => point(gamePinPosition(p, fit), p)) };
}

export function gamePinsInGameSpace(pairs: Pair[]): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: pairs.map((p) => point(gameToPseudo(p.game), p)) };
}

/** Lines from where a place sits in Leonida to where it really is. */
export function connections(pairs: Pair[], fit: Fit): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: pairs.map((p) => ({
      type: 'Feature',
      id: PAIRS.indexOf(p),
      properties: props(p),
      geometry: { type: 'LineString', coordinates: arc(gamePinPosition(p, fit), p.real) },
    })),
  };
}

/** A gentle curve so overlapping connections stay readable. */
function arc(a: LngLat, b: LngLat, steps = 24): LngLat[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-7) return [a, b];
  const mx = (a[0] + b[0]) / 2 - dy * 0.15;
  const my = (a[1] + b[1]) / 2 + dx * 0.15;
  const out: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * mx + t * t * b[0], u * u * a[1] + 2 * u * t * my + t * t * b[1]]);
  }
  return out;
}

/** Label points for regions in game space (pseudo coords). */
export function regionLabels(space: 'game' | Fit): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: PAIRS.filter((p) => p.category === 'region').map((p) => ({
      type: 'Feature',
      properties: { name: p.gameName.toUpperCase(), region: p.region },
      geometry: {
        type: 'Point',
        coordinates: space === 'game' ? gameToPseudo(p.game) : TRANSFORMS[space](p.game),
      },
    })),
  };
}

/** The detailed Leonida layer in game space, or fitted onto the real map. */
const detailCache = new Map<string, Promise<GeoJSON.FeatureCollection>>();
export function leonidaDetail(space: 'game' | Fit): Promise<GeoJSON.FeatureCollection> {
  let p = detailCache.get(space);
  if (!p) {
    p = loadDetail().then((fc) =>
      transformCollection(fc, (pt) => (space === 'game' ? gameToPseudo(pt as XY) : TRANSFORMS[space](pt as XY))),
    );
    p.catch(() => detailCache.delete(space));
    detailCache.set(space, p);
  }
  return p;
}


/** Everything outside Leonida, in game space: hides imagery beyond its shores. */
export function seaMaskGameSpace(): GeoJSON.FeatureCollection {
  return memo('sea-mask', () => {
    const mask = leonidaInGameSpace().features.find((f) => f.properties?.kind === 'mask');
    const g = mask?.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon | undefined;
    const holes = !g ? [] : g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]);
    const world = [[-170, -80], [170, -80], [170, 80], [-170, 80], [-170, -80]];
    return {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world, ...holes] } }],
    };
  });
}
