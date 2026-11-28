import maplibregl, { type Map as MLMap } from 'maplibre-gl';
import { gameToReal, pseudoToGame } from './geo';

/**
 * Satellite imagery: USGS The National Map (public domain, no API key).
 * The real map uses the tiles directly. The Leonida game layout has no
 * imagery of its own, so the same photos are reshaped into the game layout
 * in the browser, tile by tile, through the `leosat://` protocol below.
 */
const USGS = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';
const ATTRIBUTION = 'Imagery: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noreferrer">USGS The National Map</a>';
const MAX_Z = 16;

export function addSatelliteLayer(map: MLMap, kind: 'real' | 'game', beforeId?: string) {
  if (map.getLayer('x-sat')) return;
  if (!map.getSource('sat')) {
    map.addSource('sat', {
      type: 'raster',
      tiles: [kind === 'real' ? USGS : 'leosat://{z}/{x}/{y}'],
      tileSize: 256,
      maxzoom: kind === 'real' ? MAX_Z : 17,
      attribution: ATTRIBUTION,
    });
  }
  map.addLayer(
    { id: 'x-sat', type: 'raster', source: 'sat', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } },
    beforeId && map.getLayer(beforeId) ? beforeId : undefined,
  );
}

// ---------------------------------------------------------------------------
// leosat:// — satellite tiles warped into the Leonida game layout
// ---------------------------------------------------------------------------
const SIZE = 256;
const GRID = 8;
const D2R = Math.PI / 180;

const tileCache = new Map<string, Promise<ImageBitmap | null>>();
function realTile(z: number, x: number, y: number): Promise<ImageBitmap | null> {
  const key = `${z}/${x}/${y}`;
  let p = tileCache.get(key);
  if (!p) {
    const url = USGS.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
    const get = () =>
      fetch(url)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then((b) => createImageBitmap(b));
    p = get()
      .catch(() => new Promise<void>((res) => setTimeout(res, 600)).then(get))
      .catch(() => {
        tileCache.delete(key);
        return null;
      });
    tileCache.set(key, p);
    if (tileCache.size > 160) tileCache.delete(tileCache.keys().next().value as string);
  }
  return p;
}

/** Map-tile position (fractions of the world) -> real-world position (fractions of the world). */
export function gameTileToRealWorld(u: number, v: number): [number, number] {
  const lng = u * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) / D2R;
  const [rl, rt] = gameToReal(pseudoToGame([lng, lat]));
  const clamped = Math.max(-85, Math.min(85, rt));
  const ru = (rl + 180) / 360;
  const rv = (1 - Math.log(Math.tan(clamped * D2R) + 1 / Math.cos(clamped * D2R)) / Math.PI) / 2;
  return [ru, rv];
}

/** Affine map taking three source points onto three destination points. */
export function affine(s: number[][], d: number[][]): [number, number, number, number, number, number] | null {
  const det = s[0][0] * (s[1][1] - s[2][1]) + s[1][0] * (s[2][1] - s[0][1]) + s[2][0] * (s[0][1] - s[1][1]);
  if (Math.abs(det) < 1e-9) return null;
  const solve = (k: 0 | 1) => {
    const [d0, d1, d2] = [d[0][k], d[1][k], d[2][k]];
    const a = (d0 * (s[1][1] - s[2][1]) + d1 * (s[2][1] - s[0][1]) + d2 * (s[0][1] - s[1][1])) / det;
    const c = (d0 * (s[2][0] - s[1][0]) + d1 * (s[0][0] - s[2][0]) + d2 * (s[1][0] - s[0][0])) / det;
    const e = d0 - a * s[0][0] - c * s[0][1];
    return [a, c, e];
  };
  const [a, c, e] = solve(0);
  const [b, dd, f] = solve(1);
  return [a, b, c, dd, e, f];
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function toPng(c: HTMLCanvasElement | OffscreenCanvas): Promise<ArrayBuffer> {
  const blob =
    'convertToBlob' in c
      ? await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
      : await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.9));
  return blob.arrayBuffer();
}

async function warpedTile(z: number, x: number, y: number): Promise<ArrayBuffer> {
  const n = 2 ** z;
  // Real-world position of every mesh point of this tile.
  const pts: [number, number][][] = [];
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
  for (let j = 0; j <= GRID; j++) {
    pts.push([]);
    for (let i = 0; i <= GRID; i++) {
      const p = gameTileToRealWorld((x + i / GRID) / n, (y + j / GRID) / n);
      pts[j].push(p);
      minU = Math.min(minU, p[0]); maxU = Math.max(maxU, p[0]);
      minV = Math.min(minV, p[1]); maxV = Math.max(maxV, p[1]);
    }
  }
  // Source zoom whose resolution matches this tile, with at most ~3x3 tiles.
  const span = Math.max(maxU - minU, maxV - minV, 1e-9);
  let zr = Math.max(0, Math.min(MAX_Z, Math.ceil(Math.log2(1 / span))));
  let tx0 = 0, ty0 = 0, tx1 = 0, ty1 = 0;
  for (;;) {
    const m = 2 ** zr;
    tx0 = Math.floor(minU * m); tx1 = Math.floor(maxU * m);
    ty0 = Math.floor(minV * m); ty1 = Math.floor(maxV * m);
    if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) <= 9 || zr === 0) break;
    zr--;
  }
  const m = 2 ** zr;
  const cols = tx1 - tx0 + 1;
  const rows = ty1 - ty0 + 1;
  const mosaic = makeCanvas(cols * SIZE, rows * SIZE);
  const mctx = mosaic.getContext('2d') as CanvasRenderingContext2D;
  const jobs: Promise<void>[] = [];
  for (let tx = tx0; tx <= tx1; tx++)
    for (let ty = ty0; ty <= ty1; ty++) {
      if (tx < 0 || ty < 0 || tx >= m || ty >= m) continue;
      jobs.push(
        realTile(zr, tx, ty).then((img) => {
          if (img) mctx.drawImage(img, (tx - tx0) * SIZE, (ty - ty0) * SIZE, SIZE, SIZE);
        }),
      );
    }
  await Promise.all(jobs);

  const out = makeCanvas(SIZE, SIZE);
  const ctx = out.getContext('2d') as CanvasRenderingContext2D;
  const cell = SIZE / GRID;
  const src = (p: [number, number]) => [(p[0] * m - tx0) * SIZE, (p[1] * m - ty0) * SIZE];
  const tri = (d: number[][], s: number[][]) => {
    const t = affine(s, d);
    if (!t) return;
    // Grow the triangle a touch so neighbours overlap and leave no seams.
    const cx = (d[0][0] + d[1][0] + d[2][0]) / 3;
    const cy = (d[0][1] + d[1][1] + d[2][1]) / 3;
    const g = d.map(([px, py]) => [px + Math.sign(px - cx) * 0.7, py + Math.sign(py - cy) * 0.7]);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(g[0][0], g[0][1]);
    ctx.lineTo(g[1][0], g[1][1]);
    ctx.lineTo(g[2][0], g[2][1]);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(...t);
    ctx.drawImage(mosaic as CanvasImageSource, 0, 0);
    ctx.restore();
  };
  for (let j = 0; j < GRID; j++)
    for (let i = 0; i < GRID; i++) {
      const d00 = [i * cell, j * cell], d10 = [(i + 1) * cell, j * cell];
      const d01 = [i * cell, (j + 1) * cell], d11 = [(i + 1) * cell, (j + 1) * cell];
      const s00 = src(pts[j][i]), s10 = src(pts[j][i + 1]), s01 = src(pts[j + 1][i]), s11 = src(pts[j + 1][i + 1]);
      tri([d00, d10, d11], [s00, s10, s11]);
      tri([d00, d11, d01], [s00, s11, s01]);
    }
  return toPng(out);
}

let registered = false;
export function registerLeosat() {
  if (registered) return;
  registered = true;
  maplibregl.addProtocol('leosat', async (params) => {
    const [z, x, y] = params.url.replace('leosat://', '').split('/').map(Number);
    return { data: await warpedTile(z, x, y) };
  });
}
