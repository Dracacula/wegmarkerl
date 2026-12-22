import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, settled, turn, undoAll, watchSaves } from '../2026-12-17-journal-book-v2/flows/book.mjs';

/** Cover photo fit, accents in the metal of the cover, and markers that stay in place on a phone (approved 2026-12-22, proposals 1a, 2a-2c, 3A). */
const PHONE_MAX_WIDTH = 600;
const TOLERANCE_PX = 1.5;
const STILL_PX = 0.5;
const DRAG = { x: 30, y: 14 };
const DRAG_STEPS = 8;
const TURNS = 3;
const GOLD = /rgb\((181, 135, 58|212, 164, 76)\)/;
const FOILS = ['brass', 'silver', 'blind'];
const SHOT_DIR = process.env.ACCENT_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-accent-cover-markers');

const bookDto = (page) => page.evaluate(async () => (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json());
const putBook = (page, expectedRevision, documentJson) =>
  page.evaluate(
    async (body) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      return (await fetch('/api/atlas/journal/book', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken }, body: JSON.stringify(body) })).status;
    },
    { expectedRevision, documentJson },
  );

/** A photo for the cover, and markers on both sides of the first chapter's first pages. */
async function fixtures(page) {
  const { photo, tripId, pages } = await page.evaluate(async () => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    const chapter = trips.find((t) => t.activeChapter && JSON.parse(t.activeChapter.documentJson).pages.length >= 4);
    return { photo: trips.flatMap((t) => t.images)[0]?.id, tripId: chapter?.tripId, pages: chapter ? JSON.parse(chapter.activeChapter.documentJson).pages.slice(0, 4).map((p) => p.id) : [] };
  });
  assert.ok(photo && tripId, 'demo precondition: a trip photo and a chapter with four pages');
  const anchor = (i) => ({ chapterTripId: tripId, pageId: pages[i] });
  return {
    photo,
    markers: [
      { id: 'flow-note-0', kind: 'sticky', anchor: anchor(0), x: -9, y: 62, w: 24, rotation: 3, tint: 'rose', design: 'pinned', text: 'Ferry at 09:40' },
      { id: 'flow-note-1', kind: 'sticky', anchor: anchor(1), x: 85, y: 40, w: 24, rotation: 3, tint: 'sage', design: 'pinned', text: 'Table by the window' },
      { id: 'flow-ribbon-1', kind: 'ribbon', anchor: anchor(1), edge: 'top', offset: 30, colour: 'oxblood' },
    ],
  };
}

const centre = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

async function drag(page, cdp, locator, by) {
  const from = await centre(locator);
  const at = (i) => ({ x: from.x + (by.x * i) / DRAG_STEPS, y: from.y + (by.y * i) / DRAG_STEPS });
  if (cdp) {
    const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ ...from, id: 1 }]);
    for (let i = 1; i <= DRAG_STEPS; i += 1) await send('touchMove', [{ ...at(i), id: 1 }]);
    await send('touchEnd', []);
    return;
  }
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= DRAG_STEPS; i += 1) await page.mouse.move(at(i).x, at(i).y);
  await page.mouse.up();
}

/** Where the picture lies in its opening, in shares of the opening. */
const picture = (locator) =>
  locator.evaluate((img) => {
    const open = img.closest('.overflow-hidden').getBoundingClientRect();
    const box = img.getBoundingClientRect();
    const [px, py] = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    const zoom = box.width / img.offsetWidth;
    const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const [w, h] = [img.naturalWidth * scale, img.naturalHeight * scale];
    return { x: (box.x + (box.width - w) * px - open.x) / open.width, y: (box.y + (box.height - h) * py - open.y) / open.height, w: w / open.width, ratio: open.width / open.height, openW: open.width, zoom };
  });

async function stepReady(page) {
  await page.getByTestId('photo-fit-dialog').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForFunction(() => document.querySelector('[data-testid="fit-image"]')?.naturalWidth > 0, null, { timeout: LIMITS.waitMs });
  await page.getByTestId('photo-fit-dialog').evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
}
const closed = (page) => page.getByTestId('photo-fit-dialog').waitFor({ state: 'detached', timeout: LIMITS.waitMs });

async function checkCoverFit(page, cdp, press, shot, saves) {
  const onCover = page.getByTestId('book-cover-window').locator('img');
  await press(page.getByTestId('tray-tab-photo'));
  await press(page.getByTestId('cover-photo-replace'));
  await press(page.locator('[data-testid^="photo-choice-"]').first());
  await stepReady(page);
  assert.equal(await page.getByTestId('fit-shape-square').count(), 0, 'the cover step offers a shape');
  const start = await picture(page.getByTestId('fit-image'));
  assert.ok(Math.abs(start.ratio - 4 / 3) < 0.01, `the window of the step is ${start.ratio}`);
  const gap = await page.evaluate(() => {
    const at = (selector) => document.querySelector(selector).getBoundingClientRect();
    const [face, box] = [at('[data-testid="fit-cover"] [data-testid="book-cover-face"]'), at('[data-testid="fit-photo"]')];
    const title = at('[data-testid="fit-cover"] [data-testid="book-cover-title"]');
    const stage = document.querySelector('[data-testid="fit-photo"]').parentElement.getBoundingClientRect();
    const middle = Math.abs(box.left + box.width / 2 - stage.left - stage.width / 2);
    return { middle: 2 - middle, below: stage.bottom - box.bottom, above: box.top - stage.top - (stage.bottom - box.bottom), left: box.left - face.left, right: face.right - box.right, bottom: face.bottom - box.bottom, titleAbove: box.top - title.bottom };
  });
  assert.ok(Object.values(gap).every((px) => px > 0), `the photo does not lie in the cover's window: ${JSON.stringify(gap)}`);
  await shot('cover-fit');
  for (let i = 0; i < 3; i += 1) await press(page.getByTestId('fit-zoom-in'));
  const before = await picture(page.getByTestId('fit-image'));
  await drag(page, cdp, page.getByTestId('fit-photo'), DRAG);
  const moved = await picture(page.getByTestId('fit-image'));
  assert.ok(Math.abs((moved.x - before.x) * moved.openW - DRAG.x) < TOLERANCE_PX, `the picture does not follow the hand: ${JSON.stringify({ before, moved })}`);
  await shot('cover-fit-zoomed');
  await press(page.getByTestId('fit-done'));
  await closed(page);
  await settled(page, saves);

  const saved = JSON.parse((await bookDto(page)).documentJson).cover;
  assert.ok(saved.photoFit?.zoom > 1.5, `the crop was not saved: ${JSON.stringify(saved)}`);
  const shown = await picture(onCover);
  for (const key of ['x', 'y', 'w']) assert.ok(Math.abs(shown[key] - moved[key]) < 0.02, `the cover shows another crop than the step (${key}): ${JSON.stringify({ shown, moved })}`);
  const tile = await picture(page.getByTestId('cover-photo-tile').locator('img'));
  for (const key of ['x', 'y', 'w']) assert.ok(Math.abs(tile[key] - shown[key]) < 0.02, `the tile shows another crop than the cover (${key}): ${JSON.stringify({ tile, shown })}`);
  await shot('cover-fitted');

  await press(page.getByTestId('cover-photo-fit'));
  await stepReady(page);
  assert.equal(await page.getByTestId('fit-zoom').inputValue(), String(Math.round(saved.photoFit.zoom * 100) / 100));
  await press(page.getByTestId('fit-reset'));
  await page.keyboard.press('Escape');
  await closed(page);
  assert.deepEqual(await picture(onCover), shown, 'closing the step changed the cover');
}

async function checkAccents(page, press, shot) {
  await press(page.getByTestId('tray-tab-material'));
  for (const foil of FOILS) {
    const chip = page.getByTestId(`cover-foil-${foil}`);
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await press(chip);
    await page.waitForFunction((want) => document.documentElement.dataset.bookFoil === want, foil, { timeout: LIMITS.waitMs });
    const accent = await page.evaluate(() => {
      const probe = Object.assign(document.createElement('i'), { style: 'color:var(--book-brass)' });
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    assert.equal(GOLD.test(accent), foil === 'brass', `${foil}: the accent is ${accent}`);
    await shot(`foil-${foil}`);
  }
}

/** On a phone a marker never travels: sampled on every frame of a turn, each keeps its place. */
async function checkStill(page, shot) {
  for (let i = 0; i < TURNS; i += 1) {
    await page.evaluate(() => {
      const seen = (window.__places = {});
      const look = () => {
        for (const node of document.querySelectorAll('[data-testid="marker-layer"] [data-marker-id]')) {
          const { x, y, width } = node.getBoundingClientRect();
          if (width > 0) (seen[node.dataset.markerId] ??= []).push([x, y]);
        }
        window.__watching = requestAnimationFrame(look);
      };
      look();
    });
    await turn(page, 'next');
    const drift = await page.evaluate(() => {
      cancelAnimationFrame(window.__watching);
      return Object.entries(window.__places).map(([id, at]) => [id, at.length, ...[0, 1].map((axis) => Math.max(...at.map((p) => p[axis])) - Math.min(...at.map((p) => p[axis])))]);
    });
    assert.ok(drift.length > 0, 'no marker was seen during the turn');
    const moved = drift.filter(([, , x, y]) => x > STILL_PX || y > STILL_PX);
    assert.deepEqual(moved, [], `turn ${i + 1}: markers moved`);
    await shot(`still-${i + 1}`);
  }
}

async function run(page, baseUrl, shot, cdp) {
  const press = (locator) => (cdp ? locator.tap() : locator.click());
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const original = await bookDto(page);
  const { photo, markers } = await fixtures(page);
  const book = JSON.parse(original.documentJson);
  const doc = { ...book, markers, cover: { ...book.cover, front: 'photo', photoAttachmentId: photo } };
  delete doc.ribbon;
  delete doc.cover.photoFit;
  assert.equal(await putBook(page, original.revision, JSON.stringify(doc)), 200, 'the fixture book was refused');
  let failure;
  try {
    await openBook(page, baseUrl);
    await press(page.getByTestId('design-toggle'));
    await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
    await checkCoverFit(page, cdp, press, shot, saves);
    await checkAccents(page, press, shot);
    await undoAll(page);
    await settled(page, saves);
    if (cdp) {
      await press(page.getByTestId('read-toggle'));
      await checkStill(page, shot);
    }
  } catch (error) {
    failure = error;
    await shot('failed').catch(() => {});
  }
  await settled(page, saves);
  await page.goto('about:blank');
  await page.goto(baseUrl);
  assert.equal(await putBook(page, (await bookDto(page)).revision, original.documentJson), 200, 'the book could not be put back');
  if (failure) throw failure;
}

export default async ({ page, baseUrl, viewport, shot }) => {
  if (viewport.width > PHONE_MAX_WIDTH) return run(page, baseUrl, shot, null);
  await mkdir(SHOT_DIR, { recursive: true });
  const context = await page.context().browser().newContext({ viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, deviceScaleFactor: 2, storageState: await page.context().storageState(), locale: 'en-US' });
  const phone = await context.newPage();
  try {
    await run(phone, baseUrl, (name) => phone.screenshot({ path: path.join(SHOT_DIR, `phone-${name}.png`) }), await context.newCDPSession(phone));
  } finally {
    await context.close();
  }
};
