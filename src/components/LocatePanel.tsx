import { useEffect, useRef, useState } from 'react';
import { PAIR_BY_ID } from '../data';
import { useStore } from '../state';
import { flyToLocated } from '../lib/panes';

type Photo = { data: string; mediaType: 'image/jpeg'; preview: string };
type Tab = 'game' | 'real';

const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

/** Dialog for sending a gameplay photo or a real-world position, and the result card. */
export function LocatePanel() {
  const open = useStore((s) => s.locateOpen);
  const located = useStore((s) => s.located);
  const selectedId = useStore((s) => s.selectedId);
  const set = useStore((s) => s.set);
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>('game');
  const [key, setKeyState] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Real-world tab.
  const [coords, setCoords] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [coordNote, setCoordNote] = useState('');
  const [realPhoto, setRealPhoto] = useState<Photo | null>(null);
  const [finding, setFinding] = useState(false);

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

  // --- real-world tab ---------------------------------------------------------
  const pickReal = async (f?: File) => {
    if (!f) return;
    setError('');
    try {
      const [{ preparePhoto }, { readExifGps }] = await Promise.all([import('../lib/locate'), import('../lib/whereami')]);
      setRealPhoto(await preparePhoto(f));
      // Phone photos often record where they were taken.
      const gps = readExifGps(await f.arrayBuffer());
      if (gps) {
        setCoords(`${gps[1].toFixed(5)}, ${gps[0].toFixed(5)}`);
        setAccuracy(null);
        setCoordNote('Filled in from the location saved in the photo.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That file could not be opened.');
    }
  };

  const useMyLocation = async () => {
    setFinding(true);
    setError('');
    try {
      const { browserPosition } = await import('../lib/whereami');
      const p = await browserPosition();
      setCoords(`${p.real[1].toFixed(5)}, ${p.real[0].toFixed(5)}`);
      setAccuracy(p.accuracyM);
      setCoordNote(`From this device, accurate to about ${km(p.accuracyM)}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your location could not be found.');
    } finally {
      setFinding(false);
    }
  };

  const runReal = async () => {
    setBusy(true);
    setError('');
    try {
      const w = await import('../lib/whereami');
      const real = w.parseLatLng(coords);
      if (!real) throw new w.WhereError('Enter coordinates as latitude, longitude. For example: 25.7907, -80.1300');
      const result = w.placeFromGps(real, accuracy ?? 30);
      if (realPhoto) {
        const near = result.nearest ? PAIR_BY_ID.get(result.nearest.id) : undefined;
        try {
          const { renderGameShot } = await import('../lib/gameShot');
          result.shot = await renderGameShot(realPhoto.preview, {
            real,
            title: result.place,
            subtitle: result.region !== 'unknown' ? result.region : near ? `Nearest: ${near.gameName}` : 'Leonida',
            theme: useStore.getState().theme,
          });
        } catch {
          /* the position still shows without the picture */
        }
      }
      set({ located: result, locateOpen: false, selectedId: null, tour: null });
      setRealPhoto(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    setError('');
  };

  const isGps = located?.source === 'gps';
  const pair = located?.pairId ? PAIR_BY_ID.get(located.pairId) : undefined;
  const near = located?.nearest ? PAIR_BY_ID.get(located.nearest.id) : undefined;

  return (
    <>
      <dialog ref={ref} className="about locate" onClose={() => set({ locateOpen: false })} aria-labelledby="locate-title">
        <button className="icon-btn card-close" aria-label="Close" onClick={() => set({ locateOpen: false })}>
          ✕
        </button>
        <h2 id="locate-title">Locate me</h2>
        <div className="seg small locate-tabs" role="group" aria-label="What to locate from">
          <button className={tab === 'game' ? 'on' : ''} aria-pressed={tab === 'game'} onClick={() => switchTab('game')}>
            From a game photo
          </button>
          <button className={tab === 'real' ? 'on' : ''} aria-pressed={tab === 'real'} onClick={() => switchTab('real')}>
            From real life
          </button>
        </div>

        {tab === 'game' ? (
          <>
            <p>
              Take a photo of your GTA VI screen and the app estimates where you are, then marks it on both maps. It
              works best when the photo shows the minimap, the street or district name in the corner, or a recognisable
              building.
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
              . The key is saved only in this browser. Your photo goes straight from this browser to Anthropic, and
              nowhere else. Each photo costs a few cents.
            </p>
          </>
        ) : (
          <>
            <p>
              Standing somewhere in Florida? Give your real-world position and the app shows where that is in Leonida, on
              both maps. Add a photo of where you are and it also makes a mock "in-game" picture of it.
            </p>
            <div className="coord-row">
              <label className="key-field">
                <span>Latitude, longitude</span>
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  placeholder="25.7907, -80.1300"
                  data-testid="coords"
                  value={coords}
                  onChange={(e) => {
                    setCoords(e.target.value);
                    setAccuracy(null);
                    setCoordNote('');
                  }}
                />
              </label>
              <button className="btn ghost" disabled={finding} onClick={useMyLocation}>
                {finding ? 'Finding you…' : '📍 Use my location'}
              </button>
            </div>
            {coordNote && <p className="fine">{coordNote}</p>}
            <div className="photo-pick">
              <label className="btn ghost">
                📷 Take photo
                <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => pickReal(e.target.files?.[0])} />
              </label>
              <label className="btn ghost">
                Choose from library
                <input type="file" accept="image/*" hidden data-testid="real-photo-file" onChange={(e) => pickReal(e.target.files?.[0])} />
              </label>
            </div>
            {realPhoto && <img className="photo-preview" src={realPhoto.preview} alt="Your photo" />}
            <p className="fine">
              The photo is optional. Your position and photo stay in this browser: the spot is worked out here, with no
              AI and no key. The picture is your own photo with a game-style filter and a minimap, not a real screenshot
              of the game.
            </p>
          </>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          {tab === 'game' ? (
            <>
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
            </>
          ) : (
            <button className="btn" disabled={!coords.trim() || busy} onClick={runReal}>
              {busy ? 'Placing you…' : 'Put me in Leonida'}
            </button>
          )}
        </div>
      </dialog>

      {located && !selectedId && (
        <article className="card located" aria-live="polite" aria-label={isGps ? 'Your spot in Leonida' : 'Estimated location'}>
          <button className="icon-btn card-close" aria-label="Clear location" onClick={() => set({ located: null })}>
            ✕
          </button>
          <div className="card-body">
            <div className="meta">
              <span className="you-tag">{isGps ? '📍 You, in Leonida' : '📍 Your location (estimate)'}</span>
              {!isGps && <span className={'conf-badge conf-' + located.confidence}>{located.confidence} confidence</span>}
            </div>
            <h3 className="located-place">{located.place}</h3>
            <div className="addr">
              {located.region !== 'unknown' ? located.region + ' · ' : ''}
              {isGps ? `position accurate to about ${km(located.radiusM)}` : `within about ${km(located.radiusM)}`}
            </div>
            {located.shot && (
              <>
                <img className="game-shot" src={located.shot} alt={`Mock in-game picture of ${located.place}`} />
                <p className="fine">
                  A mock-up made from your photo, not a real screenshot of the game.{' '}
                  <a href={located.shot} download="me-in-leonida.jpg">
                    Save picture
                  </a>
                </p>
              </>
            )}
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
              {isGps
                ? 'The Leonida layout here is a fan drawing based on real Florida, so this shows the matching spot on that drawing, not an official in-game position.'
                : 'This is an AI estimate from one photo, placed at the matching real-world spot. It can be wrong, especially away from well-known landmarks.'}
            </p>
            <div className="actions">
              {(pair ?? near) && (
                <button className="btn" onClick={() => set({ selectedId: (pair ?? near)!.id })}>
                  Open {(pair ?? near)!.gameName}
                </button>
              )}
              <button className="btn ghost" onClick={() => flyToLocated(located.real, located.radiusM)}>
                Show on map
              </button>
              <button className="btn ghost" onClick={() => set({ locateOpen: true })}>
                {isGps ? 'Try another spot' : 'Try another photo'}
              </button>
            </div>
          </div>
        </article>
      )}
    </>
  );
}
