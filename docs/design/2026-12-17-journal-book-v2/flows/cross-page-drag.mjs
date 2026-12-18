import assert from 'node:assert/strict';
import { LIMITS, openBook, pageBoxes, turn, waitForTurnEnd } from './book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const DRAG_STEPS = 18;
const HOLD_WAIT_MS = 800;
const EDGE_INSET_PX = 8;
const SETTLE_MS = 250;
const SWIPE_STEPS = 12;
const SWIPE_PX = 140;
const SWIPE_GRID = 14;
const SAVE_DEBOUNCE_MS = 1200;
const SAVE_WAIT_MS = 15000;

const pageNodes = (page) =>
  page.locator('[data-testid="book-page"]').evaluateAll((nodes, layers) =>
    nodes
      .filter((n) => !n.closest(layers))
      .map((n) => {
        const r = n.getBoundingClientRect();
        return { key: n.dataset.pageKey, pageId: n.dataset.pageId ?? null, ids: [...n.querySelectorAll('[data-element-id]')].map((e) => e.dataset.elementId), left: r.left, top: r.top, width: r.width, height: r.height };
      }),
  '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]');

const tripOf = (p) => p.key.split(':')[0];
const editable = (spread) => spread.length === 2 && spread.every((p) => p.pageId);
const sameChapter = (a, b) => [...a, ...b].every((p) => tripOf(p) === tripOf(a[0]));

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

async function centreOf(page, elementId) {
  const box = await page.locator(`[data-element-id="${elementId}"]`).first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

async function dragTo(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= DRAG_STEPS; i += 1) await page.mouse.move(from.x + ((to.x - from.x) * i) / DRAG_STEPS, from.y + ((to.y - from.y) * i) / DRAG_STEPS);
}

/** A spread whose two pages are editable and whose left page has an item, followed by another editable spread. */
async function findRoomySpread(page) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const here = await pageNodes(page);
    if (editable(here) && here[0].ids.length > 0) {
      const ahead = await turn(page, 'next');
      const next = ahead && (await pageNodes(page));
      if (next && editable(next) && sameChapter(here, next)) {
        await turn(page, 'prev');
        return await pageNodes(page);
      }
      if (ahead) await turn(page, 'prev');
    }
    if (!(await turn(page, 'next'))) break;
  }
  return null;
}

async function desktop(page, shot) {
  const spread = await findRoomySpread(page);
  assert.ok(spread, 'no spread with an item on its left page and an editable spread after it');
  const [leftKey, rightKey] = spread.map((p) => p.key);
  const id = spread[0].ids[0];

  await page.getByTestId('design-toggle').click();
  assert.equal(await page.getByTestId('design-toggle').getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByTestId('read-toggle').getAttribute('aria-checked'), 'false');
  await shot('design-idle');

  const start = await centreOf(page, id);
  await page.mouse.click(start.x, start.y);
  await page.getByTestId('selection-thread').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
  await shot('design-selected');
  const style = page.getByTestId('item-style');
  if (await style.count()) {
    await style.click();
    await page.getByTestId('item-style-popover').waitFor({ timeout: LIMITS.waitMs });
    await shot('design-style-popover');
    await style.click();
  }
  await setTheme(page, true);
  await shot('design-selected-dark');
  await setTheme(page, false);

  const right = spread[1];
  const target = { x: right.left + right.width * 0.55, y: right.top + right.height * 0.5 };
  await dragTo(page, start, target);
  assert.equal(await page.getByTestId('carried-clone').count(), 1, 'no carried clone while dragging');
  await shot('design-carried-over-spine');
  await page.mouse.up();
  await page.waitForTimeout(SETTLE_MS);
  const dropped = await pageNodes(page);
  assert.ok(dropped.find((p) => p.key === rightKey).ids.includes(id), 'the item is not a child of the right page after the drop');
  assert.ok(!dropped.find((p) => p.key === leftKey).ids.includes(id), 'the item is still on the left page');
  assert.equal(await page.getByTestId('carried-clone').count(), 0, 'the carried clone was left behind');
  await shot('design-dropped-right');

  const held = await centreOf(page, id);
  const rightNow = dropped[1];
  const edge = { x: rightNow.left + rightNow.width - EDGE_INSET_PX, y: rightNow.top + rightNow.height * 0.5 };
  await dragTo(page, held, edge);
  await page.waitForTimeout(HOLD_WAIT_MS);
  await waitForTurnEnd(page);
  const turned = await pageNodes(page);
  assert.notEqual(turned.map((p) => p.key).join('|'), dropped.map((p) => p.key).join('|'), 'holding at the edge did not turn the spread');
  assert.equal(await page.getByTestId('carried-clone').count(), 1, 'the item was dropped by the turn instead of staying carried');
  await shot('design-hold-turned');

  const landing = turned[turned.length - 1];
  await page.mouse.move(landing.left + landing.width * 0.5, landing.top + landing.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(SETTLE_MS);
  const after = await pageNodes(page);
  assert.ok(after.some((p) => p.ids.includes(id)), `the item vanished after the hold-turn drop ${JSON.stringify({ id, keys: after.map((p) => p.key.slice(-4)), before: dropped.map((p) => p.key.slice(-4)), turned: turned.map((p) => p.key.slice(-4)) })}`);
  await shot('design-dropped-new-spread');

}

const bookState = (page) =>
  page.evaluate(async () => {
    const res = await fetch('/api/atlas/journal', { credentials: 'include' });
    const { trips } = await res.json();
    return trips
      .filter((trip) => trip.activeChapter)
      .map((trip) => ({
        tripId: trip.tripId,
        pages: JSON.parse(trip.activeChapter.documentJson).pages.map((p) => ({
          id: p.id,
          arrangedBy: p.arrangedBy,
          elements: p.elements.map((e) => [e.id, e.x, e.y, e.w, e.h, e.rotation, e.zIndex, e.slotId ?? null]),
        })),
      }));
  });

/** Counts autosave PUTs still in flight, so the flow can tell when the book has been written back. */
function watchSaves(page) {
  const state = { inFlight: 0 };
  page.on('request', (r) => r.method() === 'PUT' && r.url().includes('/api/') && (state.inFlight += 1));
  page.on('requestfinished', (r) => r.method() === 'PUT' && r.url().includes('/api/') && (state.inFlight -= 1));
  page.on('requestfailed', (r) => r.method() === 'PUT' && r.url().includes('/api/') && (state.inFlight -= 1));
  return state;
}

async function undoAll(page) {
  const undo = page.getByTestId('design-undo');
  for (let i = 0; i < 12 && (await undo.count()) > 0 && !(await undo.isDisabled()); i += 1) await undo.click();
}

async function settled(page, saves) {
  await page.waitForTimeout(SAVE_DEBOUNCE_MS);
  const deadline = Date.now() + SAVE_WAIT_MS;
  while (saves.inFlight > 0 && Date.now() < deadline) await page.waitForTimeout(100);
  assert.equal(saves.inFlight, 0, 'autosave did not finish');
}

async function swipeLeft(page, shot) {
  const before = (await pageNodes(page))[0].key;
  const spot = await page.evaluate(({ grid }) => {
    const paper = document.querySelector('[data-testid="book-page"]');
    const r = paper.getBoundingClientRect();
    for (let gy = 1; gy < grid; gy += 1) {
      for (let gx = grid - 2; gx > 1; gx -= 1) {
        const x = r.left + (r.width * gx) / grid;
        const y = r.top + (r.height * gy) / grid;
        const hit = document.elementFromPoint(x, y);
        if (hit && paper.contains(hit) && !hit.closest('[data-element-id], button, a, input, textarea')) return { x, y };
      }
    }
    return null;
  }, { grid: SWIPE_GRID });
  assert.ok(spot, 'no empty paper on the phone page to swipe on');
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  for (let i = 1; i <= SWIPE_STEPS; i += 1) await page.mouse.move(spot.x - (SWIPE_PX * i) / SWIPE_STEPS, spot.y);
  await page.mouse.up();
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  const after = (await pageNodes(page))[0].key;
  assert.notEqual(after, before, 'a swipe on empty paper did not turn the page in design mode');
}

async function phone(page, shot) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const [only] = await pageNodes(page);
    if (only?.pageId && only.ids.length > 0) break;
    if (!(await turn(page, 'next'))) break;
  }
  await page.getByTestId('design-toggle').click();
  const [only] = await pageNodes(page);
  if (only?.ids.length) {
    const c = await centreOf(page, only.ids[0]);
    await page.mouse.click(c.x, c.y);
    await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
    await shot('design-selected-phone');
    await setTheme(page, true);
    await shot('design-selected-phone-dark');
    await setTheme(page, false);
    await page.keyboard.press('Escape');
  }
  await swipeLeft(page, shot);
  await shot('design-turned-phone');
}

export default async function ({ page, baseUrl, viewport, shot }) {
  await openBook(page, baseUrl);
  await pageBoxes(page);
  const saves = watchSaves(page);
  const before = await bookState(page);
  let failure = null;
  try {
    if (viewport.width >= DESKTOP_MIN_WIDTH) await desktop(page, shot);
    else await phone(page, shot);
  } catch (error) {
    failure = error;
  } finally {
    // The demo book must end exactly as it was found, also after a failure.
    await page.mouse.up().catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    await undoAll(page);
    await settled(page, saves);
  }
  assert.deepEqual(await bookState(page), before, 'the flow did not leave the demo book as it found it');
  if (failure) throw failure;
}
