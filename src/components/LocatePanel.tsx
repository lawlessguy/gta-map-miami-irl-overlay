import { useEffect, useRef, useState } from 'react';
import { PAIR_BY_ID } from '../data';
import { useStore } from '../state';
import { flyToLocated } from '../lib/panes';

type Photo = { data: string; mediaType: 'image/jpeg'; preview: string };

const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

/** Dialog for sending a gameplay photo, and the result card. */
export function LocatePanel() {
  const open = useStore((s) => s.locateOpen);
  const located = useStore((s) => s.located);
  const selectedId = useStore((s) => s.selectedId);
  const set = useStore((s) => s.set);
  const ref = useRef<HTMLDialogElement>(null);
  const [key, setKeyState] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      import('../lib/locate').then((m) => setKeyState(m.getKey()));
    }
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (located) flyToLocated(located.real, located.radiusM);
  }, [located]);

  const pick = async (f?: File) => {
    if (!f) return;
    setError('');
    try {
      const m = await import('../lib/locate');
      setPhoto(await m.preparePhoto(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That file could not be opened.');
    }
  };

  const run = async () => {
    if (!photo || !key.trim()) return;
    setBusy(true);
    setError('');
    try {
      const m = await import('../lib/locate');
      m.setKey(key.trim());
      const result = await m.locateFromPhoto(photo, key.trim());
      set({ located: result, locateOpen: false, selectedId: null, tour: null });
      setPhoto(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const pair = located?.pairId ? PAIR_BY_ID.get(located.pairId) : undefined;

  return (
    <>
      <dialog ref={ref} className="about locate" onClose={() => set({ locateOpen: false })} aria-labelledby="locate-title">
        <button className="icon-btn card-close" aria-label="Close" onClick={() => set({ locateOpen: false })}>
          ✕
        </button>
        <h2 id="locate-title">Locate me</h2>
        <p>
          Take a photo of your GTA VI screen and the app estimates where you are, then marks it on both maps. It works
          best when the photo shows the minimap, the street or district name in the corner, or a recognisable building.
        </p>
        <div className="photo-pick">
          <label className="btn">
            📷 Take photo
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <label className="btn ghost">
            Choose from library
            <input type="file" accept="image/*" hidden data-testid="photo-file" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        </div>
        {photo && <img className="photo-preview" src={photo.preview} alt="Your gameplay photo" />}
        <label className="key-field">
          <span>Anthropic API key</span>
          <input
            type="password"
            autoComplete="off"
            placeholder="sk-ant-..."
            value={key}
            onChange={(e) => setKeyState(e.target.value)}
          />
        </label>
        <p className="fine">
          An AI reads the photo, and that is a paid service, so this needs your own key from{' '}
          <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
            the Claude Console
          </a>
          . The key is saved only in this browser. Your photo goes straight from this browser to Anthropic, and nowhere
          else. Each photo costs a few cents.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button className="btn" disabled={!photo || !key.trim() || busy} onClick={run}>
            {busy ? 'Reading the photo…' : 'Find my location'}
          </button>
          {key && (
            <button
              className="btn ghost"
              onClick={() => {
                setKeyState('');
                import('../lib/locate').then((m) => m.setKey(''));
              }}
            >
              Forget key
            </button>
          )}
        </div>
      </dialog>

      {located && !selectedId && (
        <article className="card located" aria-live="polite" aria-label="Estimated location">
          <button className="icon-btn card-close" aria-label="Clear location" onClick={() => set({ located: null })}>
            ✕
          </button>
          <div className="card-body">
            <div className="meta">
              <span className="you-tag">📍 Your location (estimate)</span>
              <span className={'conf-badge conf-' + located.confidence}>{located.confidence} confidence</span>
            </div>
            <h3 className="located-place">{located.place}</h3>
            <div className="addr">
              {located.region !== 'unknown' ? located.region + ' · ' : ''}within about {km(located.radiusM)}
            </div>
            <p className="summary">{located.explanation}</p>
            {located.clues.length > 0 && (
              <div className="sources">
                <small>What the AI saw</small>
                <ul>
                  {located.clues.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="fine">
              This is an AI estimate from one photo, placed at the matching real-world spot. It can be wrong, especially
              away from well-known landmarks.
            </p>
            <div className="actions">
              {pair && (
                <button className="btn" onClick={() => set({ selectedId: pair.id })}>
                  Open {pair.gameName}
                </button>
              )}
              <button className="btn ghost" onClick={() => flyToLocated(located.real, located.radiusM)}>
                Show on map
              </button>
              <button className="btn ghost" onClick={() => set({ locateOpen: true })}>
                Try another photo
              </button>
            </div>
          </div>
        </article>
      )}
    </>
  );
}
