import { useEffect } from 'react';
import { TOUR } from './data';
import { useStore } from './state';
import { MapStage } from './components/MapStage';
import { Sidebar } from './components/Sidebar';
import { Toolbar } from './components/Toolbar';
import { DetailCard } from './components/DetailCard';
import { About } from './components/About';
import { Legend } from './components/Legend';
import { LocatePanel } from './components/LocatePanel';

export default function App() {
  const theme = useStore((s) => s.theme);
  const panel = useStore((s) => s.panel);
  const tour = useStore((s) => s.tour);
  const selectedId = useStore((s) => s.selectedId);
  const set = useStore((s) => s.set);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // On phones the detail card and the list share the bottom sheet.
  useEffect(() => {
    if (selectedId && window.matchMedia('(max-width: 760px)').matches) set({ panel: 'none' });
  }, [selectedId, set]);

  // Starting the tour selects its first stop.
  useEffect(() => {
    if (tour !== null && selectedId !== TOUR[tour]) set({ selectedId: TOUR[tour] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour]);

  // Arrow keys step through the tour.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (s.tour === null || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'ArrowRight' && s.tour < TOUR.length - 1) set({ tour: s.tour + 1, selectedId: TOUR[s.tour + 1] });
      if (e.key === 'ArrowLeft' && s.tour > 0) set({ tour: s.tour - 1, selectedId: TOUR[s.tour - 1] });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [set]);

  // First visit: open the About panel once.
  useEffect(() => {
    try {
      if (!localStorage.getItem('seen-about') && !window.location.hash) {
        localStorage.setItem('seen-about', '1');
        set({ about: true });
      }
    } catch {
      /* ignore */
    }
  }, [set]);

  return (
    <div className={'app panel-' + panel}>
      <MapStage />
      <Sidebar />
      {panel === 'none' && (
        <button className="open-panel" onClick={() => set({ panel: 'list' })} aria-label="Show places list">
          ☰ Places
        </button>
      )}
      <Toolbar />
      <Legend />
      <DetailCard />
      <LocatePanel />
      <About />
    </div>
  );
}
