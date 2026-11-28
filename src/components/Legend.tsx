import { useStore } from '../state';

export function Legend() {
  const mode = useStore((s) => s.mode);
  const fit = useStore((s) => s.fit);
  return (
    <div className="legend" aria-label="Legend">
      <span>
        <i className="lg-game" /> In game
      </span>
      <span>
        <i className="lg-real" /> Real life
      </span>
      {mode === 'overlay' && (
        <span>
          <i className="lg-line" /> {fit === 'rough' ? 'Moved by the game' : 'Off the map'}
        </span>
      )}
    </div>
  );
}
