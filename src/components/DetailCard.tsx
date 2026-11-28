import { useEffect, useState } from 'react';
import { CATEGORIES, CONFIDENCE, PAIR_BY_ID, REGION_COLORS, SOURCES, TOUR } from '../data';
import { useStore } from '../state';
import { distanceKm } from '../lib/geo';
import { gamePinPosition } from '../lib/layers';

interface Photo {
  src: string;
  page: string;
}
const photoCache = new Map<string, Photo | null>();

function useWikiPhoto(title?: string) {
  const [photo, setPhoto] = useState<Photo | null>(title ? (photoCache.get(title) ?? null) : null);
  useEffect(() => {
    if (!title) return setPhoto(null);
    if (photoCache.has(title)) return setPhoto(photoCache.get(title)!);
    let live = true;
    setPhoto(null);
    const api =
      'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages|info&inprop=url&pithumbsize=640&titles=' +
      encodeURIComponent(title.replace(/_/g, ' '));
    fetch(api)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const page = d?.query?.pages ? (Object.values(d.query.pages)[0] as { thumbnail?: { source: string }; fullurl?: string }) : null;
        const p = page?.thumbnail?.source ? { src: page.thumbnail.source, page: page.fullurl ?? '' } : null;
        photoCache.set(title, p);
        if (live) setPhoto(p);
      })
      .catch(() => photoCache.set(title, null));
    return () => {
      live = false;
    };
  }, [title]);
  return photo;
}

export function DetailCard() {
  const s = useStore();
  const p = s.selectedId ? PAIR_BY_ID.get(s.selectedId) : undefined;
  const photo = useWikiPhoto(p?.wiki);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') s.set({ selectedId: null, tour: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s]);

  if (!p) return null;
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${p.real[1]},${p.real[0]}`;
  const shift = s.fit === 'rough' || p.offMap ? distanceKm(gamePinPosition(p, s.fit), p.real) : 0;
  const tourIdx = s.tour;

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <article className="card" aria-live="polite" aria-label={`${p.gameName} and ${p.realName}`}>
      <button className="icon-btn card-close" aria-label="Close" onClick={() => s.set({ selectedId: null, tour: null })}>
        ✕
      </button>
      {photo && (
        <a className="photo" href={photo.page} target="_blank" rel="noreferrer" title="Photo via Wikipedia">
          <img src={photo.src} alt={p.realName} loading="lazy" />
          <span>Real-world photo · Wikipedia</span>
        </a>
      )}
      <div className="card-body">
        <div className="meta">
          <span className="region-tag" style={{ ['--rc' as string]: REGION_COLORS[p.region] }}>
            {p.region}
          </span>
          <span className="cat">
            {CATEGORIES[p.category].icon} {CATEGORIES[p.category].label.replace(/s$/, '')}
          </span>
          <span className={'conf-badge conf-' + p.confidence} title={CONFIDENCE[p.confidence].blurb}>
            {CONFIDENCE[p.confidence].label} confidence
          </span>
        </div>
        <div className="pair-names">
          <div>
            <small className="game-k">IN GAME</small>
            <h3 className="game">{p.gameName}</h3>
          </div>
          <div className="arrow" aria-hidden>
            ⇄
          </div>
          <div>
            <small className="real-k">REAL LIFE</small>
            <h3 className="real">{p.realName}</h3>
            {p.address && <div className="addr">{p.address}</div>}
          </div>
        </div>
        <p className="summary">{p.summary}</p>
        {shift > 1 && (
          <p className="shift">
            {p.offMap
              ? `Its real-world inspiration lies about ${Math.round(shift * 0.621)} miles beyond Leonida's borders.`
              : `At true scale, Leonida puts this about ${Math.round(shift * 0.621)} miles from its real spot.`}
          </p>
        )}
        <div className="sources">
          <small>Sources</small>
          <ul>
            {p.sources.map((k) => (
              <li key={k}>
                <a href={SOURCES[k]?.url} target="_blank" rel="noreferrer">
                  {SOURCES[k]?.title ?? k}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="actions">
          <a className="btn" href={gmaps} target="_blank" rel="noreferrer">
            Open in Google Maps
          </a>
          <button className="btn ghost" onClick={share}>
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
        {tourIdx !== null && (
          <div className="tour-nav">
            <button
              className="btn ghost"
              disabled={tourIdx === 0}
              onClick={() => s.set({ tour: tourIdx - 1, selectedId: TOUR[tourIdx - 1] })}
            >
              ← Back
            </button>
            <span>
              Tour stop {tourIdx + 1} of {TOUR.length}
            </span>
            {tourIdx < TOUR.length - 1 ? (
              <button className="btn" onClick={() => s.set({ tour: tourIdx + 1, selectedId: TOUR[tourIdx + 1] })}>
                Next →
              </button>
            ) : (
              <button className="btn" onClick={() => s.set({ tour: null })}>
                Finish
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
