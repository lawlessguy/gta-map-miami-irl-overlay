import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { PAIRS, REGIONS } from '../data';
import type { Located } from '../state';

/**
 * Photo locator: sends a photo of a GTA VI gameplay screen to Claude, which
 * reads the HUD, minimap and scenery and estimates where the player is. The
 * call goes straight from the visitor's browser to the Anthropic API with the
 * visitor's own API key; nothing passes through a server of ours.
 */
const KEY_STORE = 'anthropic-api-key';

export const getKey = (): string => {
  try {
    return localStorage.getItem(KEY_STORE) ?? '';
  } catch {
    return '';
  }
};
export const setKey = (k: string) => {
  try {
    if (k) localStorage.setItem(KEY_STORE, k);
    else localStorage.removeItem(KEY_STORE);
  } catch {
    /* storage unavailable: the key lasts for this visit only */
  }
};

const Result = z.object({
  is_gta_gameplay: z.boolean().describe('False if the photo does not show GTA VI gameplay at all.'),
  matched_pair_id: z.string().describe('Id of the listed place the player is at or right next to, or "" if none.'),
  region: z.enum([...REGIONS, 'unknown'] as unknown as [string, ...string[]]),
  place: z.string().describe('Short name for the estimated spot, e.g. "Ocean Drive near 10th Street".'),
  latitude: z.number().describe('Real-world latitude of the equivalent spot in Florida.'),
  longitude: z.number().describe('Real-world longitude of the equivalent spot in Florida.'),
  radius_meters: z.number().describe('Honest uncertainty radius around that point, in metres.'),
  confidence: z.enum(['high', 'medium', 'low']),
  clues: z.array(z.string()).describe('The specific things seen in the photo that the estimate rests on.'),
  explanation: z.string().describe('Two or three plain sentences on how the position was worked out.'),
});

const SYSTEM = `You locate a player in Grand Theft Auto VI from a photo of their screen.

GTA VI is set in Leonida, a fictional take on Florida. Vice City stands in for Miami and its layout follows real Miami closely: the same beach strip, causeways, downtown, port, airport and neighbourhoods, under changed names. The other regions follow real Florida too. So a position in the game can be expressed as the equivalent real-world position, and that is what you return: the real-world latitude and longitude of the spot that corresponds to where the player is standing.

The photo is usually taken with a phone pointed at a TV or monitor, so expect glare, blur and an angle.

Work from evidence in the photo, strongest first:
1. HUD text. The game shows the district and street name on screen, and the pause map shows labels. Read any such text exactly.
2. The minimap or radar: coastline shape, water, bridges, road pattern, which way the player faces.
3. Recognisable buildings and landmarks. Compare with the listed places below and with what you know of the real Miami and Florida counterparts.
4. The kind of scenery: beachfront hotels, glass towers, port cranes, runways, suburbs, sawgrass swamp, island bridges, sugar fields, Gulf coast, forested hills.

Known places (id | in-game name | real-world counterpart | latitude, longitude):
${PAIRS.map((p) => `${p.id} | ${p.gameName} | ${p.realName} | ${p.real[1]}, ${p.real[0]}`).join('\n')}

Regions: ${REGIONS.join(', ')}. Mount Kalaga is a fictional mountain area with no Florida counterpart; if the player is there, use latitude 30.42, longitude -83.6 and say so.

Be honest about precision. If HUD text or a listed landmark pins the spot, give a small radius. If you can only tell the kind of area (some beach, some swamp), pick the most likely matching area, say that it is a guess, set confidence to low and give a radius of several kilometres or more. Never claim more precision than the photo supports. Each clue must be something actually visible in the photo.`;

export class LocateError extends Error {}

export async function locateFromPhoto(photo: { data: string; mediaType: 'image/jpeg' }, apiKey: string): Promise<Located> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  let response;
  try {
    response = await client.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: photo.mediaType, data: photo.data } },
            { type: 'text', text: 'Where is the player in this GTA VI gameplay photo?' },
          ],
        },
      ],
      output_config: { effort: 'medium', format: zodOutputFormat(Result) },
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new LocateError('That API key was not accepted. Check it and try again.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new LocateError('That API key is not allowed to use this model.');
    if (e instanceof Anthropic.RateLimitError) throw new LocateError('The AI service is busy or your key hit its limit. Try again in a minute.');
    if (e instanceof Anthropic.BadRequestError) throw new LocateError('The AI service rejected the request: ' + e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new LocateError('Could not reach the AI service. Check your connection.');
    if (e instanceof Anthropic.APIError) throw new LocateError('The AI service returned an error. Try again.');
    throw e;
  }
  if (response.stop_reason === 'refusal') throw new LocateError('The AI declined to read this photo. Try a different one.');
  const r = response.parsed_output;
  if (!r) throw new LocateError('The AI gave an answer the app could not read. Try again.');
  if (!r.is_gta_gameplay) throw new LocateError("That doesn't look like GTA VI gameplay. " + r.explanation);
  // Anything outside Florida and its surroundings is not a usable answer.
  if (!(r.longitude > -88.5 && r.longitude < -79.5 && r.latitude > 24.2 && r.latitude < 31.3))
    throw new LocateError('The AI could not place this photo on the map. ' + r.explanation);
  return {
    real: [r.longitude, r.latitude],
    radiusM: Math.max(50, Math.min(150000, r.radius_meters)),
    place: r.place,
    region: r.region,
    confidence: r.confidence as Located['confidence'],
    pairId: PAIRS.some((p) => p.id === r.matched_pair_id) ? r.matched_pair_id : null,
    clues: r.clues.slice(0, 6),
    explanation: r.explanation,
  };
}

/** Shrinks a photo to a size that is cheap to send and still readable. */
export async function preparePhoto(file: Blob, maxSide = 1568): Promise<{ data: string; mediaType: 'image/jpeg'; preview: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new LocateError('That file could not be opened as a picture.'));
      i.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const preview = c.toDataURL('image/jpeg', 0.85);
    return { data: preview.slice(preview.indexOf(',') + 1), mediaType: 'image/jpeg', preview };
  } finally {
    URL.revokeObjectURL(url);
  }
}
