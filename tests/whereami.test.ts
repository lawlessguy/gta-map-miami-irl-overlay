import { describe, expect, it } from 'vitest';
import { PAIR_BY_ID } from '../src/data';
import { inLeonida, parseLatLng, placeFromGps, readExifGps, WhereError } from '../src/lib/whereami';

describe('parseLatLng', () => {
  it('reads "lat, lng" into [lng, lat]', () => {
    expect(parseLatLng('25.7907, -80.1300')).toEqual([-80.13, 25.7907]);
    expect(parseLatLng(' 25.7907 -80.13 ')).toEqual([-80.13, 25.7907]);
  });
  it('rejects anything else', () => {
    expect(parseLatLng('Miami')).toBeNull();
    expect(parseLatLng('125, -80')).toBeNull();
    expect(parseLatLng('25.79')).toBeNull();
  });
});

describe('placeFromGps', () => {
  it('names the in-game place when standing on a known spot', () => {
    const p = PAIR_BY_ID.get('hotel-boardwalk')!;
    const r = placeFromGps(p.real);
    expect(r.source).toBe('gps');
    expect(r.place).toBe(p.gameName);
    expect(r.pairId).toBe(p.id);
    expect(r.region).toBe('Vice City');
  });
  it('gives the nearest known place a short way off', () => {
    // Key Biscayne: in Vice City, but not one of the listed spots.
    const r = placeFromGps([-80.1627, 25.6937]);
    expect(r.pairId).toBeNull();
    expect(r.region).toBe('Vice City');
    expect(r.nearest!.km).toBeGreaterThan(0.3);
    expect(PAIR_BY_ID.has(r.nearest!.id)).toBe(true);
  });
  it('does not name a region far from all of them', () => {
    // Jacksonville
    expect(placeFromGps([-81.6557, 30.3322]).region).toBe('unknown');
  });
  it('takes the region from a known place close by', () => {
    // Ocala: no region centre near it, but a listed place is.
    const r = placeFromGps([-81.76, 29.19]);
    expect(r.region).toBe('Mount Kalaga');
    expect(r.nearest!.id).toBe('ocala-forest');
  });
  it('refuses positions outside Florida', () => {
    expect(inLeonida([-74.006, 40.7128])).toBe(false);
    expect(() => placeFromGps([-74.006, 40.7128])).toThrow(WhereError);
  });
});

/** A minimal JPEG holding only an EXIF GPS block. */
function jpegWithGps(lat: [number, number, number], latRef: string, lng: [number, number, number], lngRef: string, le = true) {
  const tiff = new DataView(new ArrayBuffer(128));
  const u16 = (o: number, n: number) => tiff.setUint16(o, n, le);
  const u32 = (o: number, n: number) => tiff.setUint32(o, n, le);
  tiff.setUint16(0, le ? 0x4949 : 0x4d4d);
  u16(2, 42);
  u32(4, 8);
  // IFD0: one entry pointing at the GPS directory.
  u16(8, 1);
  u16(10, 0x8825); u16(12, 4); u32(14, 1); u32(18, 26);
  u32(22, 0);
  // GPS directory: refs inline, coordinates as three rationals each.
  u16(26, 4);
  const entry = (i: number, tag: number, type: number, count: number) => {
    const o = 28 + i * 12;
    u16(o, tag); u16(o + 2, type); u32(o + 4, count);
    return o + 8;
  };
  tiff.setUint8(entry(0, 1, 2, 2), latRef.charCodeAt(0));
  u32(entry(1, 2, 5, 3), 80);
  tiff.setUint8(entry(2, 3, 2, 2), lngRef.charCodeAt(0));
  u32(entry(3, 4, 5, 3), 104);
  [...lat, ...lng].forEach((n, i) => {
    const at = 80 + (i % 3) * 8 + (i >= 3 ? 24 : 0);
    u32(at, Math.round(n * 100));
    u32(at + 4, 100);
  });
  const out = new Uint8Array(4 + 2 + 6 + tiff.byteLength + 2);
  out.set([0xff, 0xd8, 0xff, 0xe1]);
  new DataView(out.buffer).setUint16(4, 2 + 6 + tiff.byteLength);
  out.set([0x45, 0x78, 0x69, 0x66, 0, 0], 6);
  out.set(new Uint8Array(tiff.buffer), 12);
  out.set([0xff, 0xd9], 12 + tiff.byteLength);
  return out.buffer;
}

describe('readExifGps', () => {
  it('reads the position a photo was taken at', () => {
    for (const le of [true, false]) {
      const got = readExifGps(jpegWithGps([25, 47, 26.52], 'N', [80, 7, 48], 'W', le))!;
      expect(got[1]).toBeCloseTo(25.7907, 4);
      expect(got[0]).toBeCloseTo(-80.13, 4);
    }
  });
  it('returns null for files without one', () => {
    expect(readExifGps(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull();
    expect(readExifGps(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toBeNull();
    expect(readExifGps(new ArrayBuffer(0))).toBeNull();
  });
});
