import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MLMap, type MapLayerMouseEvent } from 'maplibre-gl';
import { PAIRS, PAIR_BY_ID } from '../data';
import { useStore, filterPairs, type LayerKey } from '../state';
import {
  connections,
  gamePinsInGameSpace,
  gamePinsOnReal,
  leonidaInGameSpace,
  leonidaDetail,
  leonidaOnReal,
  seaMaskGameSpace,
  TRANSFORMS,
  realPins,
  regionLabels,
} from '../lib/layers';
import {
  addLeonidaLayers,
  addLineLayers,
  addPinLayers,
  blankStyle,
  LAYER_GROUPS,
  realStyle,
  removeLeonidaLayers,
  setBaseVisible,
  setData,
  setGroupVisible,
  setLeonidaOpacity,
} from '../lib/mapLayers';
import { addSatelliteLayer, registerLeosat } from '../lib/satellite';
import { GAME_FILL_IDS, GAME_MAP } from '../lib/gameStyle';
import { gameToPseudo, realToGame } from '../lib/geo';
import { registerPane, unregisterPane, type PaneRole } from '../lib/panes';

interface Props {
  role: PaneRole;
  className?: string;
  style?: React.CSSProperties;
  interactive?: boolean;
  label?: string;
}

const PIN_LAYERS = ['x-game-pins', 'x-real-pins', 'x-lines', 'x-game-pins-halo', 'x-real-pins-halo'];

const hasReal = (r: PaneRole) => r === 'real-overlay' || r === 'real-plain';
const hasLeonida = (r: PaneRole) => r !== 'real-plain';

export function MapPane({ role, className, style, interactive = true, label }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const fromRef = useRef<'tiles' | 'detail'>('tiles');
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const theme = useStore((s) => s.theme);

  // Create the map once per role.
  useEffect(() => {
    const el = ref.current!;
    const { theme: t0 } = useStore.getState();
    const map = new maplibregl.Map({
      container: el,
      style: hasReal(role) ? realStyle(t0) : blankStyle(t0),
      center: [-81.6, 27.6],
      zoom: 5.5,
      attributionControl: hasReal(role) ? { compact: true } : false,
      interactive,
      dragRotate: false,
      pitchWithRotate: false,
      maxZoom: 18,
      renderWorldCopies: false,
    });
    map.touchZoomRotate.disableRotation();
    if (interactive && role !== 'game-space')
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    if (interactive && hasReal(role)) map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }), 'bottom-left');
    mapRef.current = map;
    registerPane(role, map);

    const onStyle = () => {
      const t = useStore.getState().theme;
      // Satellite sits under everything of ours (and under the base map's labels).
      if (hasReal(role)) {
        // Above every base fill and line, below the labels that follow them.
        const base = map.getStyle().layers ?? [];
        let last = -1;
        base.forEach((l, i) => {
          if (l.type !== 'symbol') last = i;
        });
        addSatelliteLayer(map, 'real', base[last + 1]?.id);
      } else if (role === 'game-warped') {
        addSatelliteLayer(map, 'real');
      } else {
        registerLeosat();
        addSatelliteLayer(map, 'game');
        map.addSource('sat-mask', { type: 'geojson', data: seaMaskGameSpace() });
        map.addLayer({
          id: 'x-sat-mask',
          type: 'fill',
          source: 'sat-mask',
          layout: { visibility: 'none' },
          paint: { 'fill-color': GAME_MAP[t].sea },
        });
      }
      if (hasLeonida(role)) {
        fromRef.current = leonidaSource(role);
        addLeonidaLayers(map, t, fromRef.current);
      }
      if (role === 'real-overlay') addLineLayers(map);
      if (role !== 'real-plain') addPinLayers(map, 'game', t);
      if (hasReal(role)) addPinLayers(map, 'real', t);
      readyRef.current = true;
      sync(map, role, true, fromRef);
      placeMarker(map, role, markerRef);
    };
    map.on('style.load', onStyle);

    // Interaction: hover + click on pins and lines.
    let hovered: number | null = null;
    const setHover = (id: string | null) => {
      if (useStore.getState().hoverId !== id) useStore.getState().set({ hoverId: id });
    };
    const move = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      const id = (f?.properties?.id as string) ?? null;
      map.getCanvas().style.cursor = id ? 'pointer' : '';
      const idx = id ? PAIRS.findIndex((p) => p.id === id) : null;
      if (idx !== hovered) {
        hovered = idx;
        setHover(id);
      }
    };
    const leave = () => {
      map.getCanvas().style.cursor = '';
      hovered = null;
      setHover(null);
    };
    const click = (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) {
        useStore.getState().set({ selectedId: id, tour: null });
        e.preventDefault();
      }
    };
    for (const l of PIN_LAYERS) {
      map.on('mousemove', l, move);
      map.on('mouseleave', l, leave);
      map.on('click', l, click);
    }

    return () => {
      unregisterPane(role, map);
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [role, interactive]);

  // Theme switch: swap style; layers are re-added on style.load.
  const firstTheme = useRef(theme);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || theme === firstTheme.current) return;
    firstTheme.current = theme;
    readyRef.current = false;
    map.setStyle(hasReal(role) ? realStyle(theme) : blankStyle(theme));
  }, [theme, role]);

  // Keep data, visibility and highlight in step with the store.
  useEffect(() => {
    let prev = useStore.getState();
    const unsub = useStore.subscribe((s) => {
      const map = mapRef.current;
      if (!map || !readyRef.current) {
        prev = s;
        return;
      }
      const dataChanged =
        s.categories !== prev.categories || s.confidence !== prev.confidence || s.regions !== prev.regions || s.fit !== prev.fit;
      if (s.located !== prev.located || s.fit !== prev.fit) placeMarker(map, role, markerRef);
      if (dataChanged || s.layers !== prev.layers || s.opacity !== prev.opacity || s.imagery !== prev.imagery) sync(map, role, dataChanged, fromRef);
      if (s.selectedId !== prev.selectedId) highlight(map, prev.selectedId, s.selectedId, 'selected');
      if (s.hoverId !== prev.hoverId) highlight(map, prev.hoverId, s.hoverId, 'hover');
      prev = s;
    });
    return unsub;
  }, [role]);

  return (
    <div className={'map-pane ' + (className ?? '')} style={style}>
      <div ref={ref} className="map-canvas" aria-label={label} role="region" />
      {label && <div className="pane-label">{label}</div>}
    </div>
  );
}

/** The "you are here" marker from the photo locator. */
function placeMarker(map: MLMap, role: PaneRole, ref: { current: maplibregl.Marker | null }) {
  const s = useStore.getState();
  ref.current?.remove();
  ref.current = null;
  if (!s.located) return;
  const game = realToGame(s.located.real);
  const at =
    role === 'game-space' ? gameToPseudo(game) : role === 'game-warped' ? TRANSFORMS[s.fit](game) : s.located.real;
  const el = document.createElement('div');
  el.className = 'you-marker conf-' + s.located.confidence;
  el.innerHTML = '<span class="you-pulse"></span><span class="you-dot"></span><span class="you-label">' +
    (s.located.source === 'gps' ? 'You' : 'You (estimate)') +
    '</span>';
  ref.current = new maplibregl.Marker({ element: el }).setLngLat(at).addTo(map);
}

/** Where a pane's Leonida comes from: live tiles when it lines up with real life. */
function leonidaSource(role: PaneRole): 'tiles' | 'detail' {
  if (role === 'game-space') return 'detail';
  return useStore.getState().fit === 'matched' ? 'tiles' : 'detail';
}

function sync(map: MLMap, role: PaneRole, data: boolean, fromRef: { current: 'tiles' | 'detail' }) {
  const s = useStore.getState();
  const pairs = filterPairs(s);
  if (hasLeonida(role)) {
    const from = leonidaSource(role);
    if (from !== fromRef.current) {
      removeLeonidaLayers(map);
      const before = ['x-lines-glow', 'x-game-pins-halo'].find((id) => map.getLayer(id));
      addLeonidaLayers(map, s.theme, from, before);
      fromRef.current = from;
      data = true;
    }
  }
  if (data) {
    if (role === 'game-space') {
      setData(map, 'leonida', leonidaInGameSpace());
      setData(map, 'region-labels', regionLabels('game'));
      setData(map, 'game-pins', gamePinsInGameSpace(pairs));
    } else if (role !== 'real-plain') {
      setData(map, 'leonida', leonidaOnReal(s.fit));
      setData(map, 'region-labels', regionLabels(s.fit));
      setData(map, 'game-pins', gamePinsOnReal(pairs, s.fit));
    }
    if (hasLeonida(role) && fromRef.current === 'detail') {
      const space = role === 'game-space' ? 'game' : s.fit;
      leonidaDetail(space)
        .then((fc) => {
          if (map.getSource('leonida-detail')) setData(map, 'leonida-detail', fc);
        })
        .catch(() => {
          /* the simple outline still shows */
        });
    }
    if (hasReal(role)) setData(map, 'real-pins', realPins(pairs));
    if (role === 'real-overlay') {
      // Matched alignment puts pins on top of each other, so only off-map
      // places (and the true-scale fit) get connection lines.
      const lined = s.fit === 'rough' ? pairs : pairs.filter((p) => p.offMap);
      setData(map, 'lines', connections(lined, s.fit));
    }
  }
  if (hasReal(role)) setBaseVisible(map, s.layers.base);
  for (const [k, ids] of Object.entries(LAYER_GROUPS) as [Exclude<LayerKey, 'base'>, string[]][]) {
    setGroupVisible(map, ids, s.layers[k]);
  }
  // Satellite: photos replace the flat land, water and park colours; streets,
  // regions and pins stay on top.
  const sat = s.imagery === 'satellite';
  setGroupVisible(map, ['x-sat'], sat && (hasReal(role) ? s.layers.base : s.layers.leonida));
  setGroupVisible(map, ['x-sat-mask'], sat && s.layers.leonida);
  if (sat) setGroupVisible(map, ['x-land', ...GAME_FILL_IDS], false);
  // Labels need both the label toggle and their pin toggle.
  setGroupVisible(map, ['x-game-pin-labels'], s.layers.labels && s.layers.gamePins);
  setGroupVisible(map, ['x-real-pin-labels'], s.layers.labels && s.layers.realPins);
  setGroupVisible(map, ['x-region-labels'], s.layers.labels && s.layers.regions);
  setLeonidaOpacity(map, role === 'real-overlay' ? s.opacity : 1);
  if (data) {
    highlight(map, null, s.selectedId, 'selected');
    highlight(map, null, s.hoverId, 'hover');
  }
}

function highlight(map: MLMap, oldId: string | null, newId: string | null, key: 'selected' | 'hover') {
  for (const src of ['game-pins', 'real-pins', 'lines']) {
    if (!map.getSource(src)) continue;
    if (oldId && PAIR_BY_ID.has(oldId)) map.setFeatureState({ source: src, id: oldId }, { [key]: false });
    if (newId && PAIR_BY_ID.has(newId)) map.setFeatureState({ source: src, id: newId }, { [key]: true });
  }
}
