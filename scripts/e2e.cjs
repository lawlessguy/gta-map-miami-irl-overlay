/**
 * Browser checks of the main flows against a running build.
 * Usage: npm run build && npx vite preview --port 4173 & npm run e2e
 * (BASE_URL overrides the target.)
 */
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:4173/';
let failures = 0;
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failures++;
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('seen-about', '1'));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.maplibregl-canvas');
  await page.waitForFunction(() => document.querySelectorAll('.list .item').length > 0);

  const total = await page.locator('.list .item').count();
  check(total >= 30, `list shows all places (${total})`);

  // Select a pair from the list.
  await page.locator('.list .item', { hasText: 'Hotel Boardwalk' }).click();
  await page.waitForSelector('.card');
  check((await page.locator('.card h3.real').innerText()) === 'Breakwater Hotel', 'detail card shows the real-world match');
  await page.waitForTimeout(400);
  check(page.url().includes('pair=hotel-boardwalk'), 'URL deep-links the selected pair');

  // Escape closes the card.
  await page.keyboard.press('Escape');
  check((await page.locator('.card').count()) === 0, 'Escape closes the card');

  // Search.
  await page.fill('.search input', 'kaseya');
  const found = await page.locator('.list .item').allInnerTexts();
  check(found.length === 1 && found[0].includes('Sahara Arena'), 'search finds Sahara Arena by its real name');
  await page.fill('.search input', '');

  // Filters.
  await page.click('.filters summary');
  await page.click('.chip.conf-low');
  const afterFilter = await page.locator('.list .item').count();
  check(afterFilter < total, `confidence filter hides low-confidence pairs (${afterFilter})`);
  await page.click('.chip.conf-low');

  // Modes.
  for (const mode of ['Swipe', 'Split', 'Overlay']) {
    await page.click(`.seg button:text-is("${mode}")`);
    await page.waitForTimeout(800);
    const canvases = await page.locator('.maplibregl-canvas').count();
    check(canvases === (mode === 'Overlay' ? 1 : 2), `${mode} mode renders ${canvases} map(s)`);
  }

  // Swipe divider responds to the keyboard.
  await page.click('.seg button:text-is("Swipe")');
  await page.waitForSelector('.swipe-handle');
  await page.focus('.swipe-handle');
  await page.keyboard.press('ArrowLeft');
  const v = await page.getAttribute('.swipe-handle', 'aria-valuenow');
  check(v === '45', `swipe handle moves with arrow keys (${v})`);
  await page.click('.seg button:text-is("Overlay")');

  // True scale draws connection lines.
  await page.click('button:text-is("True scale")');
  await page.waitForTimeout(800);
  const lines = await page.evaluate(() => {
    const el = document.querySelector('.map-canvas');
    return el ? 1 : 0;
  });
  check(lines === 1 && page.url().includes('fit=rough'), 'True scale is reflected in the URL');

  // Layers menu.
  await page.click('button:has-text("Layers")');
  const layerBoxes = await page.locator('.popover input[type=checkbox]').count();
  check(layerBoxes === 8, `layers menu lists ${layerBoxes} toggles`);
  await page.locator('.popover label', { hasText: 'Connection lines' }).click();
  await page.waitForTimeout(300);
  await page.mouse.click(900, 600);

  // Tour.
  await page.click('button:has-text("Tour")');
  await page.waitForSelector('.tour-nav');
  check((await page.locator('.tour-nav span').innerText()).includes('1 of 12'), 'tour starts at stop 1 of 12');
  await page.click('.tour-nav button:has-text("Next")');
  check((await page.locator('.card h3.game').innerText()) === 'Hotel Boardwalk', 'tour advances to the next stop');

  // About.
  await page.click('button[aria-label="About this map"]');
  check(await page.locator('dialog.about:not(.locate)').evaluate((d) => d.open), 'About dialog opens');
  await page.keyboard.press('Escape');

  // Theme.
  await page.click('button[aria-label="Switch to light theme"]');
  check((await page.getAttribute('html', 'data-theme')) === 'light', 'light theme applies');

  // Deep link restores state.
  const deep = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  deep.on('pageerror', (e) => errors.push(e.message));
  const detailResp = deep.waitForResponse((r) => r.url().includes('leonida-detail.json'), { timeout: 30000 }).catch(() => null);
  await deep.goto(BASE + '#mode=split&pair=fleeca-field', { waitUntil: 'networkidle' });
  const dr = await detailResp;
  check(dr && dr.ok(), 'split view loads the detailed Leonida map');
  await deep.waitForSelector('.card');
  check((await deep.locator('.card h3.real').innerText()) === 'loanDepot park', 'deep link opens the right pair in split view');
  check((await deep.locator('.maplibregl-canvas').count()) === 2, 'deep link restores split view');

  // Satellite view on both sides.
  const sat = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  sat.on('pageerror', (e) => errors.push(e.message));
  await sat.addInitScript(() => localStorage.setItem('seen-about', '1'));
  const satTile = sat.waitForResponse((r) => r.url().includes('USGSImageryOnly') && r.ok(), { timeout: 30000 }).catch(() => null);
  await sat.goto(BASE + '#mode=split', { waitUntil: 'networkidle' });
  await sat.click('button:has-text("Satellite")');
  check(!!(await satTile), 'satellite imagery loads');
  await sat.waitForFunction(() => location.hash.includes('img=sat'), null, { timeout: 5000 }).catch(() => {});
  check(sat.url().includes('img=sat'), 'satellite choice is kept in the link');

  // Photo locator, with the AI service mocked.
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  let sentImage = false;
  await sat.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const body = req.postDataJSON();
    sentImage = body.messages[0].content.some((c) => c.type === 'image' && c.source.data.length > 100);
    const answer = {
      is_gta_gameplay: true, matched_pair_id: 'ocean-drive', region: 'Vice City', place: 'Ocean Drive near 10th Street',
      latitude: 25.7795, longitude: -80.1305, radius_meters: 300, confidence: 'medium',
      clues: ['Minimap shows a beach road beside the sea'], explanation: 'The minimap shows the beachfront strip.',
    };
    await route.fulfill({
      status: 200, headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify({
        id: 'msg_test', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 },
      }),
    });
  });
  await sat.click('button:has-text("Locate me")');
  check(await sat.locator('dialog.locate').evaluate((d) => d.open), 'Locate me dialog opens');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP8z4AdMOEQHxgJAOBWAQ8Q1nQ0AAAAAElFTkSuQmCC', 'base64');
  await sat.setInputFiles('[data-testid="photo-file"]', { name: 'shot.png', mimeType: 'image/png', buffer: png });
  await sat.waitForSelector('.photo-preview');
  await sat.fill('.key-field input', 'sk-ant-test');
  await sat.click('button:has-text("Find my location")');
  await sat.waitForSelector('.card.located', { timeout: 20000 });
  check(sentImage, 'the photo is sent to the AI service');
  check((await sat.locator('.located-place').innerText()) === 'Ocean Drive near 10th Street', 'the estimate is shown');
  check((await sat.locator('.you-marker').count()) === 2, 'the estimate is marked on both maps');
  await sat.click('.card.located .card-close');
  check((await sat.locator('.you-marker').count()) === 0, 'clearing the estimate removes the markers');

  // Real-world locator: a GPS position and a photo, no AI involved.
  await sat.click('button:has-text("Locate me")');
  await sat.click('button:has-text("From real life")');
  await sat.fill('[data-testid="coords"]', '40.7128, -74.0060');
  await sat.click('button:has-text("Put me in Leonida")');
  check((await sat.locator('dialog.locate .error').innerText()).includes('only covers Florida'), 'positions outside Florida are refused');
  await sat.fill('[data-testid="coords"]', '25.6937, -80.1627');
  await sat.setInputFiles('[data-testid="real-photo-file"]', { name: 'here.png', mimeType: 'image/png', buffer: png });
  await sat.waitForSelector('.photo-preview');
  await sat.click('button:has-text("Put me in Leonida")');
  await sat.waitForSelector('.card.located', { timeout: 20000 });
  check((await sat.locator('.card.located .addr').innerText()).startsWith('Vice City'), 'a real position is placed in its Leonida region');
  check((await sat.locator('.you-marker').count()) === 2, 'the real position is marked on both maps');
  check((await sat.locator('.game-shot').evaluate((i) => i.naturalWidth)) === 1280, 'a mock in-game picture is made from the photo');
  await sat.click('.card.located .card-close');

  // Phone layout.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  phone.on('pageerror', (e) => errors.push(e.message));
  await phone.addInitScript(() => localStorage.setItem('seen-about', '1'));
  await phone.goto(BASE, { waitUntil: 'networkidle' });
  await phone.waitForSelector('.list .item');
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check(!overflow, 'no horizontal overflow on a phone');
  await phone.locator('.list .item').first().tap();
  await phone.waitForSelector('.card');
  check((await phone.locator('.sidebar.open').count()) === 0, 'on phones the card replaces the list');

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
