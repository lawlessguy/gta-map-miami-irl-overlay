import { useEffect, useRef, useState } from 'react';
import { LAYER_LABELS, useStore, type LayerKey, type Mode } from '../state';
import { resetView, setLinked } from '../lib/panes';

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'overlay', label: 'Overlay', hint: 'Leonida drawn on top of the real map' },
  { id: 'swipe', label: 'Swipe', hint: 'Drag a divider between Leonida and real Florida' },
  { id: 'split', label: 'Split', hint: 'Game layout and real map side by side' },
];

export function Toolbar() {
  const s = useStore();
  const [layersOpen, setLayersOpen] = useState(false);
  const [linked, setLinkedState] = useState(true);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!layersOpen) return;
    const close = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setLayersOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [layersOpen]);

  const layerKeys = Object.keys(LAYER_LABELS) as LayerKey[];

  return (
    <div className="toolbar" role="toolbar" aria-label="Map controls">
      <div className="seg" role="tablist" aria-label="View mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={s.mode === m.id}
            title={m.hint}
            className={s.mode === m.id ? 'on' : ''}
            onClick={() => s.set({ mode: m.id })}
          >
            {m.label}
          </button>
        ))}
      </div>

      {s.mode !== 'split' && (
        <div className="seg small" role="group" aria-label="Alignment">
          <button
            className={s.fit === 'matched' ? 'on' : ''}
            aria-pressed={s.fit === 'matched'}
            title="Bend Leonida so every pair lines up with its real spot"
            onClick={() => s.set({ fit: 'matched' })}
          >
            Matched
          </button>
          <button
            className={s.fit === 'rough' ? 'on' : ''}
            aria-pressed={s.fit === 'rough'}
            title="Scale Leonida as a whole onto Florida, to see how the game condenses the state"
            onClick={() => s.set({ fit: 'rough' })}
          >
            True scale
          </button>
        </div>
      )}

      {s.mode === 'overlay' && (
        <label className="opacity" title="Leonida layer opacity">
          <span>Leonida</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.opacity}
            aria-label="Leonida layer opacity"
            onChange={(e) => s.set({ opacity: Number(e.target.value) })}
          />
        </label>
      )}

      {s.mode === 'split' && (
        <label className="check-inline" title="Move both maps together">
          <input
            type="checkbox"
            checked={linked}
            onChange={(e) => {
              setLinked(e.target.checked);
              setLinkedState(e.target.checked);
            }}
          />
          Link maps
        </label>
      )}

      <div className="seg small" role="group" aria-label="Map imagery">
        <button className={s.imagery === 'map' ? 'on' : ''} aria-pressed={s.imagery === 'map'} onClick={() => s.set({ imagery: 'map' })}>
          Map
        </button>
        <button
          className={s.imagery === 'satellite' ? 'on' : ''}
          aria-pressed={s.imagery === 'satellite'}
          title="Satellite photos on both the real map and the Leonida side"
          onClick={() => s.set({ imagery: 'satellite' })}
        >
          Satellite
        </button>
      </div>

      <button className="icon-btn locate-btn" onClick={() => s.set({ locateOpen: true })} title="Find where you are in the game from a photo of your screen, or from your real-world location">
        📷<span className="hide-sm"> Locate me</span>
      </button>

      <div className="pop-wrap" ref={popRef}>
        <button className="icon-btn" aria-expanded={layersOpen} onClick={() => setLayersOpen((v) => !v)}>
          ☰<span className="hide-sm"> Layers</span>
        </button>
        {layersOpen && (
          <div className="popover" role="menu">
            {layerKeys.map((k) => (
              <label key={k} className="check-row">
                <input type="checkbox" checked={s.layers[k]} onChange={() => s.toggleLayer(k)} />
                {LAYER_LABELS[k]}
              </label>
            ))}
          </div>
        )}
      </div>

      <button className="icon-btn" onClick={() => s.set({ tour: 0, selectedId: null })} title="Guided tour">
        ▶<span className="hide-sm"> Tour</span>
      </button>
      <button className="icon-btn hide-sm" onClick={resetView} title="Show all of Florida" aria-label="Reset view">
        ⤢
      </button>
      <button
        className="icon-btn"
        onClick={() => s.set({ theme: s.theme === 'dark' ? 'light' : 'dark' })}
        aria-label={s.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        title="Theme"
      >
        {s.theme === 'dark' ? '☀' : '☾'}
      </button>
      <button className="icon-btn" onClick={() => s.set({ about: true })} aria-label="About this map" title="About">
        ⓘ
      </button>
    </div>
  );
}
