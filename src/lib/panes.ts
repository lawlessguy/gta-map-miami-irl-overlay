import type { Map as MLMap, MapLibreEvent } from 'maplibre-gl';
import maplibregl from 'maplibre-gl';
import { LEONIDA, type Pair } from '../data';
import { useStore } from '../state';
import { gameToPseudo, mapCoords, realToGame } from './geo';
import { gamePinPosition } from './layers';
import { gameViewToReal, realViewToGame, type View } from './views';

export type PaneRole = 'real-overlay' | 'real-plain' | 'game-warped' | 'game-space';

const panes = new Map<PaneRole, MLMap>();
export const FLORIDA_BOUNDS: [[number, number], [number, number]] = [
  [-87.7, 24.3],
  [-79.8, 31.1],
];

const viewOf = (m: MLMap): View => ({ center: m.getCenter().toArray() as [number, number], zoom: m.getZoom() });

export function registerPane(role: PaneRole, map: MLMap) {
  panes.set(role, map);
  const cam = useStore.getState().camera;

  // Initial camera.
  const realStart = cam ?? null;
  const applyStart = () => {
    if (role === 'game-space') {
      if (realStart) map.jumpTo(realViewToGame(realStart));
      else map.fitBounds(gameBounds(), { padding: paneOffsets(role), animate: false });
    } else if (realStart) {
      map.jumpTo(realStart);
    } else {
      map.fitBounds(FLORIDA_BOUNDS, { padding: paneOffsets(role), animate: false });
    }
  };
  applyStart();

  map.on('move', (e: MapLibreEvent & { originalEvent?: unknown }) => {
    const mode = useStore.getState().mode;
    if (mode === 'swipe' && role === 'real-plain') {
      panes.get('game-warped')?.jumpTo(viewOf(map));
    }
    if (mode === 'split' && e.originalEvent && linked) {
      const other = panes.get(role === 'game-space' ? 'real-plain' : 'game-space');
      if (other) other.jumpTo(role === 'game-space' ? gameViewToReal(viewOf(map)) : realViewToGame(viewOf(map)));
    }
  });
  map.on('moveend', () => {
    // Remember the real-map camera for deep links and mode switches.
    let v: View | null = null;
    if (role === 'real-overlay' || role === 'real-plain') v = viewOf(map);
    else if (role === 'game-space' && !panes.has('real-plain')) v = gameViewToReal(viewOf(map));
    if (v) useStore.getState().set({ camera: { center: v.center, zoom: Math.round(v.zoom * 100) / 100 } });
  });
}

export function unregisterPane(role: PaneRole, map: MLMap) {
  if (panes.get(role) === map) panes.delete(role);
}

let linked = true;
export const setLinked = (v: boolean) => {
  linked = v;
};

let gb: [[number, number], [number, number]] | null = null;
function gameBounds(): [[number, number], [number, number]] {
  if (gb) return gb;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const f of LEONIDA.features) {
    if (f.properties?.kind !== 'land') continue;
    mapCoords(f.geometry, ([x, y]) => {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      return [x, y];
    });
  }
  gb = [gameToPseudo([minX, maxY]), gameToPseudo([maxX, minY])];
  return gb;
}

const ZOOMS: Record<string, number> = {
  'vice-city': 10.2,
  'leonida-keys': 8,
  grassrivers: 8.4,
  ambrosia: 9.3,
  'port-gellhorn': 10,
  'mount-kalaga': 5.5,
  vcia: 13.5,
  'seven-mile-bridge': 12,
  causeways: 13,
};

export function targetZoom(p: Pair) {
  return ZOOMS[p.id] ?? 15.5;
}

const narrow = () => window.matchMedia('(max-width: 760px)').matches;

/** Padding that keeps the target clear of the sidebar and detail card. */
function padding() {
  if (narrow()) return { top: 70, bottom: Math.round(window.innerHeight * 0.45), left: 30, right: 30 };
  const s = useStore.getState();
  return { top: 80, bottom: 60, left: s.panel === 'list' ? 380 : 40, right: s.selectedId || s.located ? 420 : 40 };
}

/** Padding per pane, so targets stay clear of the sidebar and detail card. */
function paneOffsets(role: PaneRole) {
  const s = useStore.getState();
  if (s.mode !== 'split') return padding();
  if (narrow()) return { top: 60, bottom: 30, left: 20, right: 20 };
  // Split panes sit beside the sidebar; only the real pane is under the card.
  if (role === 'game-space') return { top: 70, bottom: 50, left: 30, right: 30 };
  return { top: 70, bottom: 50, left: 30, right: s.selectedId || s.located ? 420 : 30 };
}

/** Fly every map to a position estimated from a photo. */
export function flyToLocated(real: [number, number], radiusM: number) {
  const zoom = radiusM <= 300 ? 16 : radiusM <= 1000 ? 14.5 : radiusM <= 5000 ? 12.5 : radiusM <= 20000 ? 10.5 : 8.5;
  flyToPair({ id: '__located', real, game: realToGame(real) } as Pair, zoom);
}

export function flyToPair(p: Pair, zoomOverride?: number) {
  const s = useStore.getState();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reduce ? 0 : 1600;
  const zoom = zoomOverride ?? targetZoom(p);
  const realView: View = { center: p.real, zoom };

  for (const [role, map] of panes) {
    const pad = paneOffsets(role);
    if (role === 'real-overlay') {
      const game = gamePinPosition(p, s.fit);
      const apart = Math.abs(game[0] - p.real[0]) + Math.abs(game[1] - p.real[1]) > 1e-4;
      if (apart && (s.fit === 'rough' || p.offMap)) {
        const b = new maplibregl.LngLatBounds(game, game).extend(p.real);
        map.fitBounds(b, { padding: pad, maxZoom: zoom, duration });
      } else {
        map.flyTo({ center: p.real, zoom, padding: pad, duration });
      }
    } else if (role === 'real-plain') {
      if (p.offMap && s.mode === 'split') map.fitBounds(FLORIDA_BOUNDS, { padding: pad, duration });
      else map.flyTo({ center: p.real, zoom, padding: pad, duration });
    } else if (role === 'game-space') {
      const gz = p.offMap ? 6.5 : realViewToGame(realView).zoom;
      map.flyTo({ center: gameToPseudo(p.game), zoom: gz, padding: pad, duration });
    }
    // game-warped follows real-plain in swipe mode.
  }
}

export function resetView() {
  for (const [role, map] of panes) {
    if (role === 'game-space') map.fitBounds(gameBounds(), { padding: paneOffsets(role) });
    else if (role !== 'game-warped') map.fitBounds(FLORIDA_BOUNDS, { padding: paneOffsets(role) });
  }
}

export const getPanes = () => panes;
