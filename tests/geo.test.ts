import { describe, expect, it } from 'vitest';
import { buildWarp, fitSimilarity, gameToPseudo, pseudoToGame, realToGame, VICE_CENTER, type LngLat } from '../src/lib/geo';
import { CONTROL_POINTS, PAIRS } from '../src/data';
import { TRANSFORMS } from '../src/lib/layers';
import { gameViewToReal, realViewToGame } from '../src/lib/views';

describe('Leonida projection', () => {
  it('puts Vice City at the layout origin', () => {
    expect(realToGame(VICE_CENTER)).toEqual([650, 740]);
  });

  it('enlarges the city relative to the rest of the state', () => {
    const beach = realToGame([-80.13, 25.78]);
    const keyWest = realToGame([-81.78, 24.555]);
    const o = realToGame(VICE_CENTER);
    const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // Real ratio is ~30x; the condensed layout should be well under that.
    expect(d(o, keyWest) / d(o, beach)).toBeLessThan(15);
  });

  it('round-trips game <-> pseudo coordinates', () => {
    expect(pseudoToGame(gameToPseudo([123, 456]))).toEqual([123, 456]);
  });
});

describe('alignment', () => {
  it('matched warp lands every on-map pair exactly on its real spot', () => {
    for (const p of PAIRS.filter((p) => !p.offMap)) {
      const [lng, lat] = TRANSFORMS.matched(p.game);
      expect(lng).toBeCloseTo(p.real[0], 4);
      expect(lat).toBeCloseTo(p.real[1], 4);
    }
  });

  it('warp is linear inside a triangle and falls back outside the hull', () => {
    const w = buildWarp([
      { game: [0, 0], real: [0, 0] },
      { game: [10, 0], real: [1, 0] },
      { game: [0, 10], real: [0, -1] },
      { game: [10, 10], real: [1, -1] },
    ]);
    expect(w([5, 5])).toEqual([0.5, -0.5]);
    const out = w([20, 0]);
    expect(out[0]).toBeCloseTo(2, 6);
  });

  it('similarity fit recovers a pure scale + shift', () => {
    const cps = [
      [0, 0],
      [100, 0],
      [0, 100],
      [50, 70],
    ].map(([x, y]) => ({ game: [x, y] as [number, number], real: [x / 100 - 80, -y / 100 + 26] as LngLat }));
    const f = fitSimilarity(cps);
    const [lng, lat] = f([50, 50]);
    // Isotropic in the local frame, so lng is stretched by 1/cos(lat).
    expect(lat).toBeCloseTo(25.5, 1);
    expect(lng).toBeGreaterThan(-79.6);
  });

  it('rough fit keeps Leonida within a few hundred km of Florida', () => {
    const vc = TRANSFORMS.rough(PAIRS.find((p) => p.id === 'vice-city')!.game);
    expect(vc[0]).toBeGreaterThan(-82);
    expect(vc[0]).toBeLessThan(-79);
    expect(vc[1]).toBeGreaterThan(24.5);
    expect(vc[1]).toBeLessThan(27.5);
  });

  it('split-view camera sync is (nearly) reversible', () => {
    const v = { center: [-80.19, 25.78] as LngLat, zoom: 12 };
    const back = gameViewToReal(realViewToGame(v));
    expect(back.center[0]).toBeCloseTo(v.center[0], 2);
    expect(back.center[1]).toBeCloseTo(v.center[1], 2);
    expect(back.zoom).toBeCloseTo(v.zoom, 0);
  });

  it('has enough control points to triangulate the whole state', () => {
    expect(CONTROL_POINTS.length).toBeGreaterThan(300);
  });
});

describe('gameToReal', () => {
  it('inverts realToGame', async () => {
    const { gameToReal, realToGame } = await import('../src/lib/geo');
    for (const p of [[-80.19, 25.77], [-81.8, 24.55], [-85.66, 30.16], [-81.38, 28.54]] as [number, number][]) {
      const back = gameToReal(realToGame(p));
      expect(back[0]).toBeCloseTo(p[0], 5);
      expect(back[1]).toBeCloseTo(p[1], 5);
    }
  });
});
