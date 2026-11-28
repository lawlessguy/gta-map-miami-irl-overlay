import { describe, expect, it } from 'vitest';
import { CATEGORIES, PAIRS, REGIONS, SOURCES, TOUR } from '../src/data';

describe('pairs.json', () => {
  it('has unique ids', () => {
    expect(new Set(PAIRS.map((p) => p.id)).size).toBe(PAIRS.length);
  });

  it.each(PAIRS.map((p) => [p.id, p] as const))('%s is complete and valid', (_id, p) => {
    expect(p.gameName.length).toBeGreaterThan(1);
    expect(p.realName.length).toBeGreaterThan(1);
    expect(p.summary.length).toBeGreaterThan(20);
    expect(Object.keys(CATEGORIES)).toContain(p.category);
    expect(REGIONS).toContain(p.region);
    expect(['high', 'medium', 'low']).toContain(p.confidence);
    expect(p.sources.length).toBeGreaterThan(0);
    for (const s of p.sources) expect(SOURCES[s], `unknown source ${s}`).toBeDefined();
    expect(p.game).toHaveLength(2);
    // Real coordinates in or near Florida (Mount Kalaga's inspiration is in Georgia).
    const [lng, lat] = p.real;
    expect(lng).toBeGreaterThan(-88);
    expect(lng).toBeLessThan(-79.5);
    expect(lat).toBeGreaterThan(24.3);
    expect(lat).toBeLessThan(p.offMap ? 36 : 31.1);
  });

  it('every region has its own pair', () => {
    for (const r of REGIONS) expect(PAIRS.some((p) => p.category === 'region' && p.region === r)).toBe(true);
  });

  it('tour stops exist', () => {
    for (const id of TOUR) expect(PAIRS.some((p) => p.id === id), id).toBe(true);
  });
});
