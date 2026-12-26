import { PAIRS, type Pair } from '../data';
import type { Located } from '../state';
import { distanceKm, realToGame, type LngLat } from './geo';

/**
 * "Where am I in Leonida?": the reverse of the photo locator. It takes a real
 * GPS position (typed in, from the browser, or read from a photo's EXIF data)
 * and works out the matching spot in the game layout. This is plain geometry,
 * so nothing leaves the browser and no API key is needed.
 */
export class WhereError extends Error {}

/** Leonida only covers Florida and the water around it. */
export const inLeonida = ([lng, lat]: LngLat) => lng > -88.5 && lng < -79.5 && lat > 24.2 && lat < 31.3;

/** Reads "25.7907, -80.1300" (or the same with a space) as [lng, lat]. */
export function parseLatLng(text: string): LngLat | null {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lng, lat];
}

const onMap = PAIRS.filter((p) => !p.offMap);
const SPOTS = onMap.filter((p) => p.category !== 'region');
const REGION_CENTRES = onMap.filter((p) => p.category === 'region');

function nearest(list: Pair[], real: LngLat): { pair: Pair; km: number } {
  let best = list[0];
  let km = Infinity;
  for (const p of list) {
    const d = distanceKm(real, p.real);
    if (d < km) {
      km = d;
      best = p;
    }
  }
  return { pair: best, km };
}

const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`);

/** The matching Leonida position for a real-world one. */
export function placeFromGps(real: LngLat, accuracyM = 30): Located {
  if (!inLeonida(real))
    throw new WhereError(
      'Leonida only covers Florida, and that position is outside it. Try coordinates in Florida, such as 25.7907, -80.1300.',
    );
  const spot = nearest(SPOTS, real);
  const region = nearest(REGION_CENTRES, real);
  // Far from every region centre and every known place, naming a region would be a stretch.
  const regionName = spot.km <= 40 ? spot.pair.region : region.km <= 120 ? region.pair.region : 'unknown';
  const [x, y] = realToGame(real);
  const place =
    spot.km < 0.15
      ? spot.pair.gameName
      : spot.km < 5
        ? `Near ${spot.pair.gameName}`
        : regionName !== 'unknown'
          ? `Out in ${regionName}`
          : 'Elsewhere in Leonida';
  return {
    source: 'gps',
    real,
    radiusM: Math.max(10, Math.min(150000, accuracyM)),
    place,
    region: regionName,
    confidence: accuracyM <= 100 ? 'high' : accuracyM <= 2000 ? 'medium' : 'low',
    pairId: spot.km < 0.15 ? spot.pair.id : null,
    nearest: { id: spot.pair.id, km: spot.km },
    clues: [],
    explanation:
      `Your real position (${real[1].toFixed(4)}, ${real[0].toFixed(4)}) lands at ${Math.round(x)}, ${Math.round(y)} on the Leonida layout. ` +
      `The closest known in-game place is ${spot.pair.gameName} (${spot.pair.realName} in real life), ${fmtKm(spot.km)} away.`,
  };
}

/** The browser's own position. */
export function browserPosition(): Promise<{ real: LngLat; accuracyM: number }> {
  return new Promise((res, rej) => {
    if (!('geolocation' in navigator)) return rej(new WhereError('This browser cannot share its location. Type coordinates instead.'));
    navigator.geolocation.getCurrentPosition(
      (p) => res({ real: [p.coords.longitude, p.coords.latitude], accuracyM: p.coords.accuracy }),
      (e) =>
        rej(
          new WhereError(
            e.code === e.PERMISSION_DENIED
              ? 'Location access was blocked. Allow it for this site, or type coordinates instead.'
              : 'Your location could not be found. Type coordinates instead.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
}

// ---------------------------------------------------------------------------
// GPS position stored in a JPEG photo (EXIF)
// ---------------------------------------------------------------------------

/** Returns the [lng, lat] a JPEG was taken at, or null if it does not say. */
export function readExifGps(buf: ArrayBuffer): LngLat | null {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off + 4 <= v.byteLength) {
      if (v.getUint8(off) !== 0xff) return null;
      const marker = v.getUint8(off + 1);
      const size = v.getUint16(off + 2);
      // APP1 holding "Exif\0\0"
      if (marker === 0xe1 && v.getUint32(off + 4) === 0x45786966 && v.getUint16(off + 8) === 0) return tiffGps(v, off + 10);
      if (marker === 0xda || size < 2) return null; // image data starts: no EXIF ahead
      off += 2 + size;
    }
  } catch {
    /* cut-off or malformed file */
  }
  return null;
}

function tiffGps(v: DataView, t: number): LngLat | null {
  const le = v.getUint16(t) === 0x4949;
  if (!le && v.getUint16(t) !== 0x4d4d) return null;
  const u16 = (o: number) => v.getUint16(t + o, le);
  const u32 = (o: number) => v.getUint32(t + o, le);
  if (u16(2) !== 42) return null;

  // Entries of the directory at `dir`, as tag -> offset of the 12-byte entry.
  const entries = (dir: number) => {
    const out = new Map<number, number>();
    const n = u16(dir);
    for (let i = 0; i < n; i++) out.set(u16(dir + 2 + i * 12), dir + 2 + i * 12);
    return out;
  };
  const gpsPtr = entries(u32(4)).get(0x8825);
  if (gpsPtr == null) return null;
  const gps = entries(u32(gpsPtr + 8));

  const ref = (tag: number) => {
    const e = gps.get(tag);
    return e == null ? '' : String.fromCharCode(v.getUint8(t + e + 8));
  };
  // Three rationals: degrees, minutes, seconds.
  const dms = (tag: number) => {
    const e = gps.get(tag);
    if (e == null || u16(e + 2) !== 5 || u32(e + 4) !== 3) return null;
    const at = u32(e + 8);
    let deg = 0;
    for (let i = 0; i < 3; i++) {
      const den = u32(at + i * 8 + 4);
      if (!den) return null;
      deg += u32(at + i * 8) / den / 60 ** i;
    }
    return deg;
  };
  const lat = dms(2);
  const lng = dms(4);
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null; // cameras write 0,0 when they have no fix
  const out: LngLat = [ref(3) === 'W' ? -lng : lng, ref(1) === 'S' ? -lat : lat];
  return Math.abs(out[1]) <= 90 && Math.abs(out[0]) <= 180 ? out : null;
}
