import { useEffect, useRef } from 'react';
import { CONFIDENCE, PAIRS, SOURCES } from '../data';
import { useStore } from '../state';

export function About() {
  const open = useStore((s) => s.about);
  const set = useStore((s) => s.set);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const counts = { high: 0, medium: 0, low: 0 };
  for (const p of PAIRS) counts[p.confidence]++;

  return (
    <dialog ref={ref} className="about" onClose={() => set({ about: false })} aria-labelledby="about-title">
      <button className="icon-btn card-close" aria-label="Close" onClick={() => set({ about: false })}>
        ✕
      </button>
      <h2 id="about-title">About this map</h2>
      <p>
        Grand Theft Auto VI is set in the state of Leonida, Rockstar's take on Florida, with Vice City standing in for
        Miami. This map pairs {PAIRS.length} places in Leonida with the real places that inspired them, so you can see
        how closely the game follows real life and where it bends it.
      </p>
      <h3>The three views</h3>
      <ul>
        <li>
          <b>Overlay</b> draws Leonida on top of the real map. <b>Matched</b> bends the drawing so every pair sits on its
          real spot. <b>True scale</b> fits Leonida onto Florida as a whole, with no bending. Dashed lines then show how
          far the game moves each place, and you can see how much it enlarges Vice City and squeezes the rest of the state.
        </li>
        <li>
          <b>Swipe</b> puts Leonida and real Florida in the same frame. Drag the divider to compare them.
        </li>
        <li>
          <b>Split</b> shows the game layout and the real map side by side. With Link maps on, moving one moves the other
          to the same places.
        </li>
      </ul>
      <h3>How sure are the matches?</h3>
      <ul>
        {(['high', 'medium', 'low'] as const).map((c) => (
          <li key={c}>
            <span className={'conf-badge conf-' + c}>{CONFIDENCE[c].label}</span> ({counts[c]}) {CONFIDENCE[c].blurb}
          </li>
        ))}
      </ul>
      <p>
        Rockstar has not officially confirmed any of these matches. Every pair links to the source that reported it.
        A few community matches are left out until their real addresses can be confirmed: Lou's (Palace Cafe &amp; Dairy),
        Simon's Tires (George's Tires and Repair) and Vice City Pawn (Americash Pawn).
      </p>
      <h3>About the Leonida map</h3>
      <p>
        The Leonida layer is an original map made for this project. It is drawn in a game-map style: flat colours, bold
        highways, parks, beaches, airports and building blocks, with no real street names. It is not Rockstar's map art,
        a screenshot or a copy of any fan-made map. Its streets, water, parks and buildings come from OpenStreetMap.
      </p>
      <p>
        In <b>Matched</b> alignment and in <b>Swipe</b>, Leonida follows real geography, so the detail holds at every
        zoom. In <b>True scale</b> and <b>Split</b>, the same detail is redrawn in the game's own layout. That layout
        condenses Florida around Vice City and enlarges the city, the way open-world maps do. Positions on the game side
        are approximate.
      </p>
      <h3>Satellite view</h3>
      <p>
        <b>Satellite</b> swaps the drawn maps for aerial photos on both sides. There are no aerial photos of the game
        world, so the Leonida side shows the same real photos of Florida, reshaped into the game layout, with Leonida's
        streets on top.
      </p>
      <h3>Locate me</h3>
      <p>
        <b>Locate me</b> sends a photo of your game screen to an AI (Claude, by Anthropic) using your own API key. It
        reads the minimap, on-screen names and scenery, and marks its best estimate on both maps. It is an estimate and
        can be wrong.
      </p>
      <h3>Credits</h3>
      <ul className="credits">
        <li>
          Base map: <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>, with map data from{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>.
        </li>
        <li>
          Leonida streets, water, parks and buildings: OpenStreetMap contributors (ODbL), via OpenFreeMap. Florida outline:{' '}
          <a href="https://github.com/topojson/us-atlas" target="_blank" rel="noreferrer">us-atlas</a> (US Census Bureau,
          public domain).
        </li>
        <li>Satellite imagery: USGS The National Map (public domain).</li>
        <li>Real-world photos: Wikipedia and Wikimedia Commons, under each image's own license.</li>
        <li>
          Research:{' '}
          {Object.values(SOURCES).map((s, i) => (
            <span key={s.url}>
              {i > 0 && ', '}
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title.split(':')[0]}
              </a>
            </span>
          ))}
          .
        </li>
      </ul>
      <p className="disclaimer">
        Unofficial fan project. Not affiliated with, endorsed by, or connected to Rockstar Games or Take-Two Interactive.
        Grand Theft Auto and related names are trademarks of their respective owners.
      </p>
    </dialog>
  );
}
