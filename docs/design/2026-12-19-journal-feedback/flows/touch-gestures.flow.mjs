import assert from 'node:assert/strict';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, movedOnPage, openBook, pageBoxes, placeOnPage, settled, stableBox, turn, undoAll, waitForTurnEnd, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SWIPE_STEPS = 12;
const SWIPE_PX = 220;
const DRAG_STEPS = 10;
const DRAG_DELTA = { x: 36, y: 48 };
const DRAG_TOLERANCE_PX = 12;
const STEP_MS = 16;
const SETTLE_MS = 250;
/** The book follows the tray's new height a moment after a tap (`DOUBLE_PRESS_MS`). */
const RESCALE_WAIT_MS = 700;
const SPOT_GRID = 14;

const pageKeys = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) => nodes.filter((n) => !n.closest(layers)).map((n) => n.dataset.pageKey).join('|'),
    '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]');

/** Real touch input through the browser's input pipeline, so implicit pointer capture behaves as on a phone. */
function touchPointer(cdp) {
  let clock = Date.now() / 1000;
  /** Event timestamps follow a virtual 60 Hz clock, so release velocity does not depend on how fast the machine delivers CDP calls. */
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));
  return {
    async tap(x, y) {
      await send('touchStart', x, y);
      await pause();
      await send('touchEnd', x, y);
    },
    async drag(from, to) {
      await send('touchStart', from.x, from.y);
      for (let i = 1; i <= DRAG_STEPS; i += 1) {
        await pause();
        await send('touchMove', from.x + ((to.x - from.x) * i) / DRAG_STEPS, from.y + ((to.y - from.y) * i) / DRAG_STEPS);
      }
      await send('touchEnd', to.x, to.y);
    },
  };
}

const emptyPaperSpot = (page) =>
  page.evaluate((grid) => {
    const paper = document.querySelector('[data-testid="book-page"]:not([data-testid="book-parked"] *)');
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
  }, SPOT_GRID);

async function swipeOnPaper(page, touch) {
  for (let step = 0; step <= LIMITS.maxTurns && !(await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').count()); step += 1) await turn(page, 'next');
  const before = await pageKeys(page);
  const spot = await emptyPaperSpot(page);
  assert.ok(spot, 'no empty paper to swipe on');
  await touch.drag(spot, { x: spot.x - SWIPE_PX, y: spot.y });
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.notEqual(await pageKeys(page), before, 'a touch swipe on empty paper did not turn the page');
}

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

async function findNote(page) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const id = await page.evaluate(() => {
      const paper = document.querySelector('[data-testid="book-page"]:not([data-testid="book-parked"] *)');
      if (!paper?.dataset.pageId) return null;
      for (const el of paper.querySelectorAll('[data-element-type="note"]')) {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (hit?.closest('[data-element-id]')?.dataset.elementId === el.dataset.elementId) return el.dataset.elementId;
      }
      return null;
    });
    if (id) return id;
    if (!(await turn(page, 'next'))) break;
  }
  return null;
}

async function dragSelected(page, touch) {
  const id = await findNote(page);
  assert.ok(id, 'no editable page with a note to drag');
  await page.getByTestId('design-toggle').click();
  const note = page.locator(`[data-element-id="${id}"]`).first();
  const start = await stableBox(note);
  await touch.tap(centre(start).x, centre(start).y);
  await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await page.getByTestId('book').evaluate((el) => getComputedStyle(el).touchAction), 'none', 'book touch-action is not none in design mode');
  await page.waitForTimeout(RESCALE_WAIT_MS);
  const placed = await placeOnPage(note);
  const from = centre(await stableBox(note));
  await touch.drag(from, { x: from.x + DRAG_DELTA.x, y: from.y + DRAG_DELTA.y });
  await page.waitForTimeout(SETTLE_MS);
  const moved = movedOnPage(placed, await placeOnPage(note));
  assert.ok(
    Math.abs(moved.x - DRAG_DELTA.x) <= DRAG_TOLERANCE_PX && Math.abs(moved.y - DRAG_DELTA.y) <= DRAG_TOLERANCE_PX,
    `touch drag moved the note by ${JSON.stringify(moved)}, expected about ${JSON.stringify(DRAG_DELTA)}`,
  );
}

export default async function ({ page, baseUrl, viewport }) {
  if (viewport.width >= PHONE_MAX_WIDTH) return;
  const state = await page.context().storageState();
  const browser = page.context().browser();
  const context = await browser.newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  const cdp = await context.newCDPSession(phone);
  const touch = touchPointer(cdp);
  try {
    await openBook(phone, baseUrl);
    await pageBoxes(phone);
    assert.equal(await phone.getByTestId('book').evaluate((el) => getComputedStyle(el).touchAction), 'pan-y', 'book touch-action is not pan-y in read mode');
    await swipeOnPaper(phone, touch);
    const saves = watchSaves(phone);
    const before = await bookState(phone);
    let failure = null;
    try {
      await dragSelected(phone, touch);
    } catch (error) {
      failure = error;
    } finally {
      await phone.keyboard.press('Escape').catch(() => {});
      await undoAll(phone);
      await settled(phone, saves);
    }
    await assertBookRestored(phone, before);
    if (failure) throw failure;
  } finally {
    await context.close();
  }
}
