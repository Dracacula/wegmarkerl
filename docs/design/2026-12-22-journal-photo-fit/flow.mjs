import assert from 'node:assert/strict';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, settled, turn, undoAll, waitForTurnEnd, watchSaves } from '../2026-12-17-journal-book-v2/flows/book.mjs';

/** Fitting photos (approved 2026-12-22, proposal A): the step after a pick and an upload, moving and zooming by mouse, touch and keys, shapes and sizes, galleries. */
const PHONE_MAX_WIDTH = 600;
const PAGES = '[data-testid="book-page"][data-mode="design"]:not([data-testid="book-parked"] *)';
const DAY_PAGES = '[data-testid="book-page"][data-page-kind="day"]:not([data-testid="book-parked"] *)';
const MAX_ELEMENTS = 30;
const DRAG = { x: 24, y: 18 };
const DRAG_STEPS = 8;
const TOLERANCE_PX = 1.5;
const TEXT_WIDTH_PCT = 88;
const UPLOAD = { width: 1600, height: 1000 };

const documents = (page) =>
  page.evaluate(async () => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    return trips.filter((t) => t.activeChapter).map((t) => ({ tripId: t.tripId, title: t.title, images: t.images.map((i) => i.id), photoDays: t.images.map((i) => i.dayId).filter(Boolean), doc: JSON.parse(t.activeChapter.documentJson) }));
  });
const elementsOf = async (page) => (await documents(page)).flatMap(({ tripId, doc }) => doc.pages.flatMap((p) => p.elements.map((e) => ({ ...e, tripId }))));

/** Where the picture lies in its opening, read from what is on screen. */
const picture = (page) =>
  page.getByTestId('fit-image').evaluate((img) => {
    const open = img.closest('.overflow-hidden').getBoundingClientRect();
    const box = img.getBoundingClientRect();
    const [px, py] = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    return { left: box.x + (box.width - w) * px - open.x, top: box.y + (box.height - h) * py - open.y, w, h, openW: open.width, openH: open.height };
  });

function assertCovered(p, label) {
  assert.ok(p.left <= TOLERANCE_PX && p.top <= TOLERANCE_PX && p.left + p.w >= p.openW - TOLERANCE_PX && p.top + p.h >= p.openH - TOLERANCE_PX, `${label}: a gap shows in the frame ${JSON.stringify(p)}`);
}

async function stepReady(page) {
  await page.getByTestId('photo-fit-dialog').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForFunction(() => document.querySelector('[data-testid="fit-image"]')?.naturalWidth > 0, null, { timeout: LIMITS.waitMs });
  await page.getByTestId('photo-fit-dialog').evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
}

const closed = (page) => page.getByTestId('photo-fit-dialog').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
const centre = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

function hands(page, cdp) {
  if (!cdp) {
    return {
      press: (locator) => locator.click(),
      async drag(locator, by) {
        const from = await centre(locator);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        for (let i = 1; i <= DRAG_STEPS; i += 1) await page.mouse.move(from.x + (by.x * i) / DRAG_STEPS, from.y + (by.y * i) / DRAG_STEPS);
        await page.mouse.up();
      },
    };
  }
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    press: (locator) => locator.tap(),
    async drag(locator, by) {
      const from = await centre(locator);
      await send('touchStart', [{ ...from, id: 1 }]);
      for (let i = 1; i <= DRAG_STEPS; i += 1) await send('touchMove', [{ x: from.x + (by.x * i) / DRAG_STEPS, y: from.y + (by.y * i) / DRAG_STEPS, id: 1 }]);
      await send('touchEnd', []);
    },
    async pinch(locator, from, to) {
      const c = await centre(locator);
      const two = (gap) => [{ x: c.x - gap / 2, y: c.y, id: 1 }, { x: c.x + gap / 2, y: c.y, id: 2 }];
      await send('touchStart', two(from));
      for (let i = 1; i <= DRAG_STEPS; i += 1) await send('touchMove', two(from + ((to - from) * i) / DRAG_STEPS));
      await send('touchEnd', []);
    },
  };
}

/** Opens a day with its own photos where the toolbox adds to: the rightmost day page on screen. A phone has no chapter tabs and leafs there. */
async function openPhotoDay(page, press, trips) {
  const chapters = trips
    .map(({ title, doc, photoDays }) => ({ title, turns: doc.pages.length, ids: doc.pages.filter((p) => p.kind === 'day' && photoDays.includes(p.dayId) && p.elements.length < MAX_ELEMENTS).map((p) => p.id) }))
    .filter(({ ids }) => ids.length > 0);
  const wanted = chapters.flatMap(({ ids }) => ids);
  const leaf = async (turns) => {
    for (let i = 0; i <= turns; i += 1) {
      if (wanted.includes(await page.locator(DAY_PAGES).evaluateAll((nodes) => nodes.at(-1)?.dataset.pageId))) return true;
      if (!(await turn(page, 'next'))) return false;
    }
    return false;
  };
  if ((await page.getByTestId('chapter-tab').count()) === 0) return leaf(LIMITS.maxTurns);
  for (const { title, turns } of chapters) {
    const tab = page.locator(`[data-testid="chapter-tab"][aria-label*=${JSON.stringify(title)}]`);
    if ((await tab.count()) === 0) continue;
    await press(tab.first());
    await waitForTurnEnd(page);
    if (await leaf(turns)) return true;
  }
  return false;
}

async function run(page, baseUrl, shot, cdp) {
  const { press, drag, pinch } = hands(page, cdp);
  const saves = watchSaves(page);
  await openBook(page, baseUrl);
  const all = await documents(page);
  const before = await bookState(page);
  assert.ok(await openPhotoDay(page, press, all), 'no day with its own photos found');
  await press(page.getByTestId('design-toggle'));
  await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
  const known = new Set((await elementsOf(page)).map((e) => e.id));
  let uploaded = null;
  try {
    // Pick: the step opens, a drag moves the picture exactly with the hand, no gap can appear.
    await press(page.getByTestId('tray-tab-memories'));
    await press(page.getByTestId('tray-item-photo'));
    await press(page.locator('[data-testid^="photo-choice-"]').first());
    await stepReady(page);
    await shot('fit-step');
    await press(page.getByTestId('fit-zoom-in'));
    await press(page.getByTestId('fit-zoom-in'));
    const start = await picture(page);
    await drag(page.getByTestId('fit-photo'), DRAG);
    const moved = await picture(page);
    assert.ok(Math.abs(moved.left - start.left - DRAG.x) < TOLERANCE_PX && Math.abs(moved.top - start.top - DRAG.y) < TOLERANCE_PX, `the picture does not follow the hand: ${JSON.stringify({ start, moved })}`);
    await drag(page.getByTestId('fit-photo'), { x: 900, y: 900 });
    assertCovered(await picture(page), 'dragged far');
    const zoomBefore = Number(await page.getByTestId('fit-zoom').inputValue());
    if (pinch) {
      await pinch(page.getByTestId('fit-photo'), 60, 90);
      const zoomed = Number(await page.getByTestId('fit-zoom').inputValue());
      assert.ok(Math.abs(zoomed / zoomBefore - 1.5) < 0.05, `a pinch by 1.5 zoomed ${zoomBefore} to ${zoomed}`);
    } else {
      const over = await centre(page.getByTestId('fit-photo'));
      await page.mouse.move(over.x, over.y);
      await page.getByTestId('fit-photo').focus();
      await page.mouse.wheel(0, -200);
      await page.waitForFunction((z) => Number(document.querySelector('[data-testid="fit-zoom"]').value) > z, zoomBefore, { timeout: LIMITS.waitMs });
      const atWheel = await picture(page);
      await page.keyboard.press('ArrowLeft');
      const nudged = await picture(page);
      assert.ok(nudged.left < atWheel.left, 'the arrow key does not move the picture');
    }
    assertCovered(await picture(page), 'zoomed');
    await press(page.getByTestId('fit-shape-square'));
    await press(page.getByTestId('fit-size-large'));
    assertCovered(await picture(page), 'square');
    await shot('fit-square-large');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, 'the step makes the page scroll sideways');
    await press(page.getByTestId('fit-size-medium'));
    const inStep = await picture(page);
    await press(page.getByTestId('fit-done'));
    await closed(page);
    await settled(page, saves);
    const added = (await elementsOf(page)).find((e) => !known.has(e.id));
    assert.ok(added?.fit?.zoom > 1, `the fit was not saved: ${JSON.stringify(added)}`);
    assert.ok(Math.abs(added.w - TEXT_WIDTH_PCT / 2) < 0.1, `medium is ${added.w}% wide`);
    const onPage = page.locator(`${PAGES} [data-element-id="${added.id}"] img`);
    const share = await onPage.evaluate((img) => img.getBoundingClientRect().width / img.closest('.overflow-hidden').getBoundingClientRect().width);
    assert.ok(Math.abs(share - added.fit.zoom) < 0.05, `the page shows zoom ${share}, saved is ${added.fit.zoom}`);
    assert.ok(inStep.w > 0);
    await shot('placed');

    // Reopen from the toolbox: the saved fit is there, Reset removes it.
    await press(page.getByTestId('tray-tab-element'));
    await press(page.getByTestId('option-fit-photo').first());
    await stepReady(page);
    assert.equal(await page.getByTestId('fit-zoom').inputValue(), String(Math.round(added.fit.zoom * 100) / 100));
    await press(page.getByTestId('fit-reset'));
    await press(page.getByTestId('fit-done'));
    await closed(page);
    await settled(page, saves);
    assert.equal((await elementsOf(page)).find((e) => e.id === added.id).fit, undefined, 'Reset left a fit behind');

    // Upload: the step opens at once and unlocks when the file is there.
    const jpeg = await page.evaluate(async ({ width, height }) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const g = canvas.getContext('2d');
      const sky = g.createLinearGradient(0, 0, width, height);
      sky.addColorStop(0, '#2f6f8f');
      sky.addColorStop(1, '#e8b260');
      g.fillStyle = sky;
      g.fillRect(0, 0, width, height);
      return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    }, UPLOAD);
    const imagesBefore = new Set((await documents(page)).flatMap((t) => t.images));
    await press(page.getByTestId('tray-tab-memories'));
    await press(page.getByTestId('tray-item-photo'));
    await page.route('**/attachments*', async (route) => {
      if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    await page.getByTestId('photo-upload').setInputFiles({ name: 'flow-fit.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') });
    await stepReady(page);
    assert.equal(await page.getByTestId('fit-done').isDisabled(), true, 'the photo can be placed before it is uploaded');
    await press(page.getByTestId('fit-zoom-in'));
    await shot('uploading');
    await page.waitForFunction(() => !document.querySelector('[data-testid="fit-done"]').disabled, null, { timeout: LIMITS.waitMs });
    uploaded = (await documents(page)).map((t) => ({ tripId: t.tripId, id: t.images.find((i) => !imagesBefore.has(i)) })).find((t) => t.id);
    assert.ok(uploaded, 'the upload is not among the trip photos');
    await press(page.getByTestId('fit-done'));
    await closed(page);
    await settled(page, saves);
    const fromUpload = (await elementsOf(page)).find((e) => e.attachmentId === uploaded.id);
    assert.ok(Math.abs(fromUpload?.fit?.zoom - 1.25) < 0.01, `the fit made during the upload is lost: ${JSON.stringify(fromUpload)}`);

    // Gallery: selected first, then a press on a tile opens the step for that photo.
    const onSpread = await page.locator(`${PAGES}`).evaluateAll((nodes) => nodes.map((n) => n.dataset.pageId));
    assert.ok(onSpread.length > 0);
    await press(page.getByTestId('tray-tab-memories'));
    await press(page.getByTestId('tray-item-gallery'));
    const gallery = page.locator(`${PAGES} [data-element-type="gallery"][data-selected="true"]`);
    await gallery.waitFor({ timeout: LIMITS.waitMs });
    const tile = gallery.locator('[data-fit-tile]').first();
    if ((await tile.count()) > 0) {
      const photoId = await tile.getAttribute('data-fit-tile');
      await press(page.getByTestId('tray-tab-element'));
      await press(page.getByTestId('option-fit-photo').first());
      await stepReady(page);
      assert.equal(await page.getByTestId('fit-size-large').count(), 0, 'a gallery tile offers a size');
      await press(page.getByTestId('fit-zoom-in'));
      await drag(page.getByTestId('fit-photo'), DRAG);
      await shot('gallery-tile');
      await press(page.getByTestId('fit-done'));
      await closed(page);
      await settled(page, saves);
      const id = await gallery.getAttribute('data-element-id');
      const saved = (await elementsOf(page)).find((e) => e.id === id);
      assert.ok(saved.fits?.[photoId]?.zoom > 1, `the tile's fit was not saved: ${JSON.stringify(saved)}`);
      await press(tile);
      await stepReady(page);
      assert.equal(await page.getByTestId('fit-zoom').inputValue(), String(saved.fits[photoId].zoom), 'a press on the tile opened another photo');
      await page.keyboard.press('Escape');
      await closed(page);
    } else {
      throw new Error('the gallery on this page has no photos, so its fit cannot be checked');
    }
  } finally {
    await page.keyboard.press('Escape');
    await undoAll(page);
    await settled(page, saves);
    if (uploaded) {
      const status = await page.evaluate(async ({ id, tripId }) => {
        const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
        return (await fetch(`/api/trips/${tripId}/attachments/${id}`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRF-Token': me.csrfToken } })).status;
      }, uploaded);
      assert.ok(status < 300, `the test photo could not be removed: ${status}`);
    }
  }
  await assertBookRestored(page, before);
}

export default async ({ page, baseUrl, viewport, shot }) => {
  if (viewport.width > PHONE_MAX_WIDTH) return run(page, baseUrl, shot, null);
  const context = await page.context().browser().newContext({ viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, deviceScaleFactor: 2, storageState: await page.context().storageState(), locale: 'en-US' });
  const phone = await context.newPage();
  try {
    await run(phone, baseUrl, async (name) => {
      await phone.screenshot({ path: `${process.env.FIT_SHOT_DIR ?? '/tmp'}/fit-phone-${name}.png` });
    }, await context.newCDPSession(phone));
  } finally {
    await context.close();
  }
};
