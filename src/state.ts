import { create } from 'zustand';
import { CATEGORIES, PAIRS, REGIONS, type Category, type Confidence, type Pair, type Region } from './data';
import type { Fit } from './lib/layers';

export type Mode = 'overlay' | 'swipe' | 'split';
export type Theme = 'dark' | 'light';
export type Imagery = 'map' | 'satellite';

/** A position on both maps: estimated from a gameplay photo, or worked out from a real GPS position. */
export interface Located {
  /** 'photo' (the default) is an AI estimate; 'gps' is a real position placed in the game layout. */
  source?: 'photo' | 'gps';
  /** The closest known in-game place, for 'gps' positions. */
  nearest?: { id: string; km: number };
  /** A mock "in-game" picture made from the visitor's own photo (a data URL). */
  shot?: string;
  real: [number, number];
  radiusM: number;
  place: string;
  region: string;
  confidence: 'high' | 'medium' | 'low';
  pairId: string | null;
  clues: string[];
  explanation: string;
}
export type LayerKey = 'base' | 'leonida' | 'regions' | 'roads' | 'gamePins' | 'realPins' | 'lines' | 'labels';

export const LAYER_LABELS: Record<LayerKey, string> = {
  base: 'Real-world base map',
  leonida: 'Leonida map (land, water, parks)',
  regions: 'Leonida regions',
  roads: 'Leonida streets',
  gamePins: 'In-game spots',
  realPins: 'Real-world spots',
  lines: 'Connection lines',
  labels: 'Labels',
};

export interface Camera {
  center: [number, number];
  zoom: number;
}

interface State {
  mode: Mode;
  fit: Fit;
  opacity: number;
  swipe: number;
  layers: Record<LayerKey, boolean>;
  categories: Category[];
  confidence: Confidence[];
  regions: Region[];
  query: string;
  selectedId: string | null;
  hoverId: string | null;
  theme: Theme;
  imagery: Imagery;
  located: Located | null;
  locateOpen: boolean;
  tour: number | null;
  panel: 'list' | 'none';
  about: boolean;
  camera: Camera | null;
  set: (p: Partial<State>) => void;
  toggleLayer: (k: LayerKey) => void;
  toggleIn: <K extends 'categories' | 'confidence' | 'regions'>(key: K, v: State[K][number]) => void;
  select: (id: string | null) => void;
}

const ALL_CATS = Object.keys(CATEGORIES) as Category[];
const ALL_CONF: Confidence[] = ['high', 'medium', 'low'];
const DEFAULT_LAYERS: Record<LayerKey, boolean> = {
  base: true,
  leonida: true,
  regions: true,
  roads: true,
  gamePins: true,
  realPins: true,
  lines: true,
  labels: true,
};

// --- URL hash <-> state ---------------------------------------------------------
function parseHash(): Partial<State> {
  const out: Partial<State> = {};
  let q: URLSearchParams;
  try {
    q = new URLSearchParams(window.location.hash.slice(1));
  } catch {
    return out;
  }
  const mode = q.get('mode');
  if (mode === 'overlay' || mode === 'swipe' || mode === 'split') out.mode = mode;
  const fit = q.get('fit');
  if (fit === 'matched' || fit === 'rough') out.fit = fit;
  const op = Number(q.get('op'));
  if (q.has('op') && op >= 0 && op <= 1) out.opacity = op;
  const sel = q.get('pair');
  if (sel && PAIRS.some((p) => p.id === sel)) out.selectedId = sel;
  const list = <T extends string>(k: string, all: readonly T[]) => {
    const v = q.get(k);
    if (v == null) return undefined;
    return v.split(',').filter((x): x is T => (all as readonly string[]).includes(x));
  };
  const cats = list('cat', ALL_CATS);
  if (cats) out.categories = cats;
  const conf = list('conf', ALL_CONF);
  if (conf) out.confidence = conf;
  const reg = list('region', REGIONS);
  if (reg) out.regions = reg;
  if (q.get('img') === 'sat') out.imagery = 'satellite';
  const theme = q.get('theme');
  if (theme === 'light' || theme === 'dark') out.theme = theme;
  const at = q.get('at')?.split(',').map(Number);
  if (at && at.length === 3 && at.every((n) => Number.isFinite(n))) out.camera = { center: [at[1], at[0]], zoom: at[2] };
  return out;
}

export function stateToHash(s: State): string {
  const q = new URLSearchParams();
  if (s.mode !== 'overlay') q.set('mode', s.mode);
  if (s.fit !== 'matched') q.set('fit', s.fit);
  if (s.opacity !== 0.85) q.set('op', s.opacity.toFixed(2));
  if (s.selectedId) q.set('pair', s.selectedId);
  if (s.categories.length !== ALL_CATS.length) q.set('cat', s.categories.join(','));
  if (s.confidence.length !== ALL_CONF.length) q.set('conf', s.confidence.join(','));
  if (s.regions.length !== REGIONS.length) q.set('region', s.regions.join(','));
  if (s.theme !== 'dark') q.set('theme', s.theme);
  if (s.imagery === 'satellite') q.set('img', 'sat');
  if (s.camera)
    q.set('at', `${s.camera.center[1].toFixed(4)},${s.camera.center[0].toFixed(4)},${s.camera.zoom.toFixed(2)}`);
  return q.toString();
}

const initialTheme = (): Theme => {
  try {
    const t = localStorage.getItem('theme');
    if (t === 'light' || t === 'dark') return t;
  } catch {
    /* storage unavailable */
  }
  return 'dark';
};

export const useStore = create<State>((set, get) => ({
  mode: 'overlay',
  fit: 'matched',
  opacity: 0.85,
  swipe: 0.5,
  layers: { ...DEFAULT_LAYERS },
  categories: ALL_CATS,
  confidence: ALL_CONF,
  regions: [...REGIONS],
  query: '',
  selectedId: null,
  hoverId: null,
  theme: initialTheme(),
  imagery: 'map',
  located: null,
  locateOpen: false,
  tour: null,
  panel: 'list',
  about: false,
  camera: null,
  ...parseHash(),
  set: (p) => set(p),
  toggleLayer: (k) => set({ layers: { ...get().layers, [k]: !get().layers[k] } }),
  toggleIn: (key, v) => {
    const cur = get()[key] as string[];
    set({ [key]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } as Partial<State>);
  },
  select: (id) => set({ selectedId: id }),
}));

/** Pairs passing the current filters (search is applied separately in the list). */
export function filterPairs(s: Pick<State, 'categories' | 'confidence' | 'regions'>): Pair[] {
  return PAIRS.filter(
    (p) => s.categories.includes(p.category) && s.confidence.includes(p.confidence) && s.regions.includes(p.region),
  );
}

export const ALL = { categories: ALL_CATS, confidence: ALL_CONF, regions: REGIONS };

// Keep the URL in step with the state (replaceState: no history spam).
let hashTimer: number | undefined;
useStore.subscribe((s) => {
  window.clearTimeout(hashTimer);
  hashTimer = window.setTimeout(() => {
    const h = stateToHash(s);
    const url = window.location.pathname + window.location.search + (h ? '#' + h : '');
    window.history.replaceState(null, '', url);
  }, 250);
  try {
    localStorage.setItem('theme', s.theme);
  } catch {
    /* ignore */
  }
});
