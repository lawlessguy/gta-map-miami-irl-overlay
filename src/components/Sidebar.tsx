import { useEffect, useMemo, useRef } from 'react';
import Fuse from 'fuse.js';
import { CATEGORIES, CONFIDENCE, PAIRS, REGIONS, REGION_COLORS, type Category, type Pair } from '../data';
import { ALL, filterPairs, useStore } from '../state';

const fuse = new Fuse(PAIRS, {
  keys: ['gameName', 'realName', 'address', 'region', 'summary'],
  threshold: 0.35,
  ignoreLocation: true,
});

export function Sidebar() {
  const s = useStore();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA') {
        e.preventDefault();
        s.set({ panel: 'list' });
        setTimeout(() => inputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s]);

  const filtered = filterPairs(s);
  const shown = useMemo(() => {
    const allowed = new Set(filtered.map((p) => p.id));
    if (!s.query.trim()) return filtered;
    return fuse
      .search(s.query.trim())
      .map((r) => r.item)
      .filter((p) => allowed.has(p.id));
  }, [filtered, s.query]);

  const grouped = REGIONS.map((r) => ({ region: r, items: shown.filter((p) => p.region === r) })).filter(
    (g) => g.items.length,
  );
  const usedCats = (Object.keys(CATEGORIES) as Category[]).filter((c) => PAIRS.some((p) => p.category === c));
  const filtersActive =
    s.categories.length !== ALL.categories.length ||
    s.confidence.length !== ALL.confidence.length ||
    s.regions.length !== ALL.regions.length;

  return (
    <aside className={'sidebar ' + (s.panel === 'list' ? 'open' : 'closed')} aria-label="Locations">
      <header className="brand">
        <div>
          <h1>
            <span className="neon">LEONIDA</span> × <span className="neon2">FLORIDA</span>
          </h1>
          <p className="tag">GTA VI's Vice City and its real-world twins</p>
        </div>
        <button className="icon-btn close-panel" aria-label="Hide list" onClick={() => s.set({ panel: 'none' })}>
          ✕
        </button>
      </header>

      <div className="search">
        <input
          ref={inputRef}
          type="search"
          placeholder="Search places (press /)"
          value={s.query}
          aria-label="Search places"
          onChange={(e) => s.set({ query: e.target.value })}
        />
      </div>

      <details className="filters" open={filtersActive || undefined}>
        <summary>
          Filters {filtersActive && <span className="pill">on</span>}
          <span className="count">
            {shown.length} of {PAIRS.length}
          </span>
        </summary>
        <div className="chip-group" aria-label="Confidence">
          <span className="chip-label">Confidence</span>
          {ALL.confidence.map((c) => (
            <button
              key={c}
              className={'chip conf-' + c + (s.confidence.includes(c) ? ' on' : '')}
              aria-pressed={s.confidence.includes(c)}
              title={CONFIDENCE[c].blurb}
              onClick={() => s.toggleIn('confidence', c)}
            >
              {CONFIDENCE[c].label}
            </button>
          ))}
        </div>
        <div className="chip-group" aria-label="Category">
          <span className="chip-label">Category</span>
          {usedCats.map((c) => (
            <button
              key={c}
              className={'chip' + (s.categories.includes(c) ? ' on' : '')}
              aria-pressed={s.categories.includes(c)}
              onClick={() => s.toggleIn('categories', c)}
            >
              {CATEGORIES[c].icon} {CATEGORIES[c].label}
            </button>
          ))}
        </div>
        <div className="chip-group" aria-label="Region">
          <span className="chip-label">Region</span>
          {REGIONS.map((r) => (
            <button
              key={r}
              className={'chip' + (s.regions.includes(r) ? ' on' : '')}
              aria-pressed={s.regions.includes(r)}
              style={{ ['--rc' as string]: REGION_COLORS[r] }}
              onClick={() => s.toggleIn('regions', r)}
            >
              <i className="dot" /> {r}
            </button>
          ))}
        </div>
        {filtersActive && (
          <button
            className="link-btn"
            onClick={() => s.set({ categories: ALL.categories, confidence: ALL.confidence, regions: [...ALL.regions] })}
          >
            Reset filters
          </button>
        )}
      </details>

      <div className="list" role="list">
        {grouped.length === 0 && <p className="empty">No places match. Try clearing the search or filters.</p>}
        {grouped.map((g) => (
          <section key={g.region}>
            <h2 style={{ color: REGION_COLORS[g.region] }}>
              {g.region} <span>{g.items.length}</span>
            </h2>
            {g.items.map((p) => (
              <Item key={p.id} p={p} />
            ))}
          </section>
        ))}
      </div>
    </aside>
  );
}

function Item({ p }: { p: Pair }) {
  const selected = useStore((s) => s.selectedId === p.id);
  const hovered = useStore((s) => s.hoverId === p.id);
  const set = useStore((s) => s.set);
  return (
    <button
      role="listitem"
      className={'item' + (selected ? ' selected' : '') + (hovered ? ' hovered' : '')}
      onClick={() => set({ selectedId: p.id, tour: null, ...(matchMedia('(max-width: 760px)').matches ? { panel: 'none' } : {}) })}
      onMouseEnter={() => set({ hoverId: p.id })}
      onMouseLeave={() => set({ hoverId: null })}
    >
      <span className="item-icon" aria-hidden>
        {CATEGORIES[p.category].icon}
      </span>
      <span className="item-text">
        <span className="game">{p.gameName}</span>
        <span className="real">{p.realName}</span>
      </span>
      <span className={'conf-dot conf-' + p.confidence} title={`${CONFIDENCE[p.confidence].label} confidence`} />
    </button>
  );
}
