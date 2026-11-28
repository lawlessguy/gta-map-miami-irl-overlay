import Delaunator from 'delaunator';

export type LngLat = [number, number];
/** Game-map coordinates: x right, y down, roughly 0..1000 across Leonida. */
export type XY = [number, number];

// ---------------------------------------------------------------------------
// Leonida layout. Our stylized Leonida is an original drawing: real Florida
// geography put through a "game map" compression centered on Vice City, so
// the city is enlarged and distances to the rest of the state shrink, the way
// open-world maps condense a real place. It is NOT traced from the game.
// ---------------------------------------------------------------------------
export const VICE_CENTER: LngLat = [-80.1937, 25.7743];
const K = 11.4;
const P = 0.62;
const OX = 650;
const OY = 740;
const RAD = Math.PI / 180;
const KM_LNG = Math.cos(VICE_CENTER[1] * RAD) * 111.32;
const KM_LAT = 110.57;

export function realToGame([lng, lat]: LngLat): XY {
  const dx = (lng - VICE_CENTER[0]) * KM_LNG;
  const dy = (lat - VICE_CENTER[1]) * KM_LAT;
  const r = Math.hypot(dx, dy);
  if (r < 1e-9) return [OX, OY];
  const s = (K * Math.pow(r, P)) / r;
  return [round(OX + dx * s), round(OY - dy * s)];
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Places game coordinates on a neutral pseudo-globe for the game-space map. */
export function gameToPseudo([x, y]: XY): LngLat {
  return [(x - 500) / 100, (500 - y) / 100];
}
export function pseudoToGame([lng, lat]: LngLat): XY {
  return [lng * 100 + 500, 500 - lat * 100];
}

// ---------------------------------------------------------------------------
// Alignment between game space and the real map
// ---------------------------------------------------------------------------
export interface ControlPoint {
  game: XY;
  real: LngLat;
}
export type Transform = (p: XY) => LngLat;

/** Least-squares affine game -> real, used outside the triangulated area. */
export function fitAffine(cps: ControlPoint[]): Transform {
  // Solve [x y 1] * A = [lng lat] via normal equations.
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const bl = [0, 0, 0];
  const bt = [0, 0, 0];
  for (const { game, real } of cps) {
    const v = [game[0], game[1], 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) m[i][j] += v[i] * v[j];
      bl[i] += v[i] * real[0];
      bt[i] += v[i] * real[1];
    }
  }
  const a = solve3(m, bl);
  const b = solve3(m, bt);
  return ([x, y]) => [a[0] * x + a[1] * y + a[2], b[0] * x + b[1] * y + b[2]];
}

/** Least-squares similarity (uniform scale + rotation + shift, no shear). */
export function fitSimilarity(cps: ControlPoint[]): Transform {
  // Work in a locally isotropic frame: u = lng*cos(lat0), v = lat; game y flipped.
  const lat0 = cps.reduce((s, c) => s + c.real[1], 0) / cps.length;
  const c0 = Math.cos(lat0 * RAD);
  const src = cps.map((c) => [c.game[0], -c.game[1]]);
  const dst = cps.map((c) => [c.real[0] * c0, c.real[1]]);
  const n = cps.length;
  const ms = mean(src);
  const md = mean(dst);
  let sxx = 0;
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    const sx = src[i][0] - ms[0];
    const sy = src[i][1] - ms[1];
    const dx = dst[i][0] - md[0];
    const dy = dst[i][1] - md[1];
    sxx += sx * sx + sy * sy;
    a += sx * dx + sy * dy;
    b += sx * dy - sy * dx;
  }
  a /= sxx;
  b /= sxx;
  return ([x, y]) => {
    const sx = x - ms[0];
    const sy = -y - ms[1];
    const u = a * sx - b * sy + md[0];
    const v = b * sx + a * sy + md[1];
    return [u / c0, v];
  };
}

/**
 * Piecewise-affine warp: control points are triangulated in game space and
 * each triangle is mapped linearly onto its real-world counterpart, so every
 * control point lands exactly on its real location.
 */
export function buildWarp(cps: ControlPoint[]): Transform {
  const pts = cps.map((c) => c.game);
  const del = Delaunator.from(pts);
  const tris = del.triangles;
  const fallback = fitAffine(cps);
  // Bounding boxes for a quick reject.
  const boxes: number[][] = [];
  for (let t = 0; t < tris.length; t += 3) {
    const a = pts[tris[t]];
    const b = pts[tris[t + 1]];
    const c = pts[tris[t + 2]];
    boxes.push([
      Math.min(a[0], b[0], c[0]),
      Math.min(a[1], b[1], c[1]),
      Math.max(a[0], b[0], c[0]),
      Math.max(a[1], b[1], c[1]),
    ]);
  }
  return (p) => {
    for (let t = 0, k = 0; t < tris.length; t += 3, k++) {
      const bx = boxes[k];
      if (p[0] < bx[0] - 1e-9 || p[0] > bx[2] + 1e-9 || p[1] < bx[1] - 1e-9 || p[1] > bx[3] + 1e-9) continue;
      const i0 = tris[t];
      const i1 = tris[t + 1];
      const i2 = tris[t + 2];
      const w = barycentric(p, pts[i0], pts[i1], pts[i2]);
      if (w && w[0] >= -1e-9 && w[1] >= -1e-9 && w[2] >= -1e-9) {
        const r0 = cps[i0].real;
        const r1 = cps[i1].real;
        const r2 = cps[i2].real;
        return [
          w[0] * r0[0] + w[1] * r1[0] + w[2] * r2[0],
          w[0] * r0[1] + w[1] * r1[1] + w[2] * r2[1],
        ];
      }
    }
    return fallback(p);
  };
}

function barycentric(p: XY, a: XY, b: XY, c: XY): [number, number, number] | null {
  const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (Math.abs(d) < 1e-12) return null;
  const w0 = ((b[1] - c[1]) * (p[0] - c[0]) + (c[0] - b[0]) * (p[1] - c[1])) / d;
  const w1 = ((c[1] - a[1]) * (p[0] - c[0]) + (a[0] - c[0]) * (p[1] - c[1])) / d;
  return [w0, w1, 1 - w0 - w1];
}

function mean(a: number[][]): [number, number] {
  let x = 0;
  let y = 0;
  for (const p of a) {
    x += p[0];
    y += p[1];
  }
  return [x / a.length, y / a.length];
}

function solve3(m: number[][], b: number[]): number[] {
  const a = m.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r;
    [a[c], a[piv]] = [a[piv], a[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k];
    }
  }
  return [a[0][3] / a[0][0], a[1][3] / a[1][1], a[2][3] / a[2][2]];
}

// ---------------------------------------------------------------------------
// GeoJSON helpers
// ---------------------------------------------------------------------------
type Coords = number[] | Coords[];

export function mapCoords<T extends GeoJSON.Geometry>(g: T, fn: (p: [number, number]) => [number, number]): T {
  const walk = (c: Coords): Coords =>
    typeof c[0] === 'number' ? (fn(c as [number, number]) as Coords) : (c as Coords[]).map(walk);
  if (g.type === 'GeometryCollection') {
    return { ...g, geometries: g.geometries.map((x) => mapCoords(x, fn)) };
  }
  return { ...g, coordinates: walk((g as GeoJSON.Point).coordinates as Coords) } as T;
}

export function transformCollection(
  fc: GeoJSON.FeatureCollection,
  fn: (p: [number, number]) => [number, number],
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: fc.features.map((f) => ({ ...f, geometry: mapCoords(f.geometry, fn) })),
  };
}

/** Haversine distance in km. */
export function distanceKm(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Inverse of realToGame: where a game-layout point sits in the real world. */
export function gameToReal([x, y]: XY): LngLat {
  const gx = x - OX;
  const gy = OY - y;
  const rg = Math.hypot(gx, gy);
  if (rg < 1e-9) return VICE_CENTER;
  const r = Math.pow(rg / K, 1 / P);
  const s = r / rg;
  return [VICE_CENTER[0] + (gx * s) / KM_LNG, VICE_CENTER[1] + (gy * s) / KM_LAT];
}
