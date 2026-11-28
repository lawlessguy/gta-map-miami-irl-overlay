import { useEffect, useRef } from 'react';
import { PAIR_BY_ID } from '../data';
import { useStore } from '../state';
import { flyToPair } from '../lib/panes';
import { MapPane } from './MapPane';

export function MapStage() {
  const mode = useStore((s) => s.mode);
  const swipe = useStore((s) => s.swipe);
  const selectedId = useStore((s) => s.selectedId);

  // Fly whenever the selection changes (and once the panes exist after a mode switch).
  useEffect(() => {
    if (!selectedId) return;
    const p = PAIR_BY_ID.get(selectedId);
    if (!p) return;
    const t = window.setTimeout(() => flyToPair(p), 60);
    return () => window.clearTimeout(t);
  }, [selectedId, mode]);

  if (mode === 'overlay') {
    return (
      <div className="stage">
        <MapPane role="real-overlay" className="full" label="" />
      </div>
    );
  }
  if (mode === 'swipe') {
    return (
      <div className="stage">
        <MapPane role="real-plain" className="full" />
        <MapPane
          role="game-warped"
          className="full swipe-top"
          interactive={false}
          style={{ clipPath: `inset(0 ${(1 - swipe) * 100}% 0 0)` }}
        />
        <SwipeDivider />
        <div className="swipe-tag left">LEONIDA</div>
        <div className="swipe-tag right">REAL FLORIDA</div>
      </div>
    );
  }
  return (
    <div className="stage split">
      <MapPane role="game-space" className="half" label="Leonida (game layout)" />
      <MapPane role="real-plain" className="half" label="Real Florida" />
    </div>
  );
}

function SwipeDivider() {
  const swipe = useStore((s) => s.swipe);
  const set = useStore((s) => s.set);
  const dragging = useRef(false);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!dragging.current) return;
      const stage = document.querySelector('.stage') as HTMLElement;
      const r = stage.getBoundingClientRect();
      set({ swipe: Math.min(0.98, Math.max(0.02, (e.clientX - r.left) / r.width)) });
    };
    const up = () => (dragging.current = false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [set]);

  return (
    <div className="swipe-divider" style={{ left: `${swipe * 100}%` }}>
      <button
        className="swipe-handle"
        aria-label="Drag to compare Leonida and real Florida"
        role="slider"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(swipe * 100)}
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') set({ swipe: Math.max(0.02, swipe - 0.05) });
          if (e.key === 'ArrowRight') set({ swipe: Math.min(0.98, swipe + 0.05) });
        }}
      >
        ⟷
      </button>
    </div>
  );
}
