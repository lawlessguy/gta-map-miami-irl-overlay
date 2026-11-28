import { gameToPseudo, pseudoToGame, realToGame, type LngLat, type XY } from './geo';
import { TRANSFORMS } from './layers';

export interface View {
  center: LngLat;
  zoom: number;
}

const pxDeg = (zoom: number, px = 60) => (px * 360) / (256 * 2 ** zoom);

function scaleBetween(f: (p: LngLat) => LngLat, c: LngLat, zoom: number): number {
  const d = pxDeg(zoom);
  const o = f(c);
  const e = f([c[0] + d, c[1]]);
  const n = f([c[0], c[1] + d]);
  const de = Math.hypot(e[0] - o[0], e[1] - o[1]);
  const dn = Math.hypot(n[0] - o[0], n[1] - o[1]);
  return Math.sqrt((de * dn) / (d * d)) || 1;
}

const realToPseudo = (p: LngLat) => gameToPseudo(realToGame(p));
const pseudoToReal = (p: LngLat) => TRANSFORMS.matched(pseudoToGame(p) as XY);

/** The game-space view that shows the same places as a real-map view. */
export function realViewToGame(v: View): View {
  const s = scaleBetween(realToPseudo, v.center, v.zoom);
  return { center: realToPseudo(v.center), zoom: clampZoom(v.zoom - Math.log2(s)) };
}

export function gameViewToReal(v: View): View {
  const s = scaleBetween(pseudoToReal, v.center, v.zoom);
  return { center: pseudoToReal(v.center), zoom: clampZoom(v.zoom - Math.log2(s)) };
}

const clampZoom = (z: number) => Math.max(1, Math.min(18, z));
