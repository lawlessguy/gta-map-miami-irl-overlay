import maplibregl from 'maplibre-gl';
import type { Theme } from '../state';
import type { LngLat } from './geo';
import { leonidaOnReal } from './layers';
import { addLeonidaLayers, blankStyle, setData } from './mapLayers';

/**
 * A mock "in-game" picture: the visitor's own photo with a game-style colour
 * grade and a simple HUD (a minimap of the Leonida map at their spot, and the
 * in-game place name). It is drawn in the browser. It is not a screenshot of
 * the game and is labelled as a mock-up in the picture itself.
 */
const W = 1280;
const H = 720;
const MINI = 210;

/** The Leonida map around a real position, as a small square picture. */
function minimap(real: LngLat, theme: Theme, size: number): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.style.cssText = `position:fixed;left:-10000px;top:0;width:${size}px;height:${size}px;pointer-events:none`;
    document.body.appendChild(el);
    let map: maplibregl.Map | null = null;
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      let out: HTMLCanvasElement | null = null;
      try {
        if (ok && map) {
          out = document.createElement('canvas');
          out.width = out.height = size;
          out.getContext('2d')!.drawImage(map.getCanvas(), 0, 0, size, size);
        }
      } catch {
        out = null;
      }
      map?.remove();
      el.remove();
      resolve(out);
    };
    try {
      map = new maplibregl.Map({
        container: el,
        style: blankStyle(theme),
        center: real,
        zoom: 14.6,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      map.on('style.load', () => {
        addLeonidaLayers(map!, theme, 'tiles');
        setData(map!, 'leonida', leonidaOnReal('matched'));
        map!.once('idle', () => finish(true));
      });
      map.on('error', () => {
        /* a failed tile still leaves a usable picture */
      });
      window.setTimeout(() => finish(true), 9000);
    } catch {
      finish(false);
    }
  });
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('The photo could not be drawn.'));
    i.src = src;
  });

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws the mock-up and returns it as a JPEG data URL. */
export async function renderGameShot(
  photoUrl: string,
  info: { real: LngLat; title: string; subtitle: string; theme: Theme },
): Promise<string> {
  const [img, mini] = await Promise.all([loadImage(photoUrl), minimap(info.real, info.theme, MINI)]);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // The photo, cropped to fill a 16:9 frame, with punchier colours.
  const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const dw = img.naturalWidth * k;
  const dh = img.naturalHeight * k;
  ctx.filter = 'saturate(1.4) contrast(1.12) brightness(1.03)';
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  ctx.filter = 'none';

  // Warm sunset tint and a vignette.
  const tint = ctx.createLinearGradient(0, 0, 0, H);
  tint.addColorStop(0, 'rgba(255, 96, 170, 0.20)');
  tint.addColorStop(0.55, 'rgba(255, 170, 80, 0.12)');
  tint.addColorStop(1, 'rgba(40, 20, 90, 0.22)');
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.72);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Minimap, bottom left.
  const mx = 36;
  const my = H - MINI - 36;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 14;
  roundRect(ctx, mx, my, MINI, MINI, 16);
  ctx.fillStyle = '#12101f';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, mx, my, MINI, MINI, 16);
  ctx.clip();
  if (mini) ctx.drawImage(mini, mx, my, MINI, MINI);
  ctx.restore();
  roundRect(ctx, mx, my, MINI, MINI, 16);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();
  // The player arrow.
  const cx = mx + MINI / 2;
  const cy = my + MINI / 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 8, cy + 9);
  ctx.lineTo(cx, cy + 4);
  ctx.lineTo(cx - 8, cy + 9);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#12101f';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  if (mini) {
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillText('Map data © OpenStreetMap', mx + 2, H - 18);
  }

  // Place name, bottom right.
  ctx.textAlign = 'right';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px Inter, system-ui, sans-serif';
  ctx.fillText(info.title, W - 40, H - 74, W - MINI - 140);
  ctx.font = '600 21px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillText(info.subtitle, W - 40, H - 42, W - MINI - 140);

  // Say what this is, in the picture itself.
  ctx.textAlign = 'left';
  ctx.shadowBlur = 4;
  ctx.font = '700 12px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.fillText('FAN MOCK-UP · NOT A GAME SCREENSHOT', 36, 36);

  return c.toDataURL('image/jpeg', 0.9);
}
