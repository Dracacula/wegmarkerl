import assert from 'node:assert/strict';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, movedOnPage, openBook, pageBoxes, placeOnPage, settled, stableBox, turn, undoAll, waitForTurnEnd, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SWIPE_PX = 220;
const DRAG_STEPS = 10;
const DRAG_DELTA = { x: 36, y: 48 };
const DRAG_TOLERANCE_PX = 12;
const STEP_MS = 16;
const SETTLE_MS = 250;
const STILL_PX = 1;
/** The book follows the tray's new height a moment after a press (`DOUBLE_PRESS_MS`). */
const RESCALE_WAIT_MS = 700;
const SPOT_GRID = 14;
/** Both inside the edge-tap zone; markers that stick out take the outer 24 px of the page where they are. */
const EDGE_INSETS_PX = [12, 32];
/** The browser moves a tap this close to a button onto the button. */
const CONTROL_CLEARANCE_PX = 24;
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const pageKeys = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) => nodes.filter((n) => !n.closest(layers)).map((n) => n.dataset.pageKey).join('|'), TURN_LAYERS);

const pause = (ms = STEP_MS) => new Promise((resolve) => setTimeout(resolve, ms));
const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const lerp = (a, b, i) => ({ x: a.x + ((b.x - a.x) * i) / DRAG_STEPS, y: a.y + ((b.y - a.y) * i) / DRAG_STEPS });

/** One input surface per pointer kind: a mouse on the desktop page, real touch events through CDP on the phone. */
function mouseInput(page) {
  return {
    kind: 'mouse',
    async tap(x, y) {
      await page.mouse.click(x, y);
    },
    async drag(from, to) {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let i = 1; i <= DRAG_STEPS; i += 1) {
        const p = lerp(from, to, i);
        await page.mouse.move(p.x, p.y);
        await pause();
      }
      await page.mouse.up();
    },
    async doubleTap(x, y) {
      await page.mouse.dblclick(x, y);
    },
  };
}

function touchInput(page, cdp) {
  let clock = Date.now() / 1000;
  /** Event timestamps follow a virtual 60 Hz clock, so release velocity does not depend on how fast the machine delivers CDP calls. */
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  return {
    kind: 'touch',
    async tap(x, y) {
      await send('touchStart', x, y);
      await pause();
      await send('touchEnd', x, y);
    },
    async drag(from, to) {
      await send('touchStart', from.x, from.y);
      for (let i = 1; i <= DRAG_STEPS; i += 1) {
        await pause();
        const p = lerp(from, to, i);
        await send('touchMove', p.x, p.y);
      }
      await send('touchEnd', to.x, to.y);
    },
    async doubleTap(x, y) {
      await this.tap(x, y);
      await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: px, clientY: py })), [x, y]);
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

const outerEdgeSpot = (page, inset) =>
  page.evaluate(([px, clearance]) => {
    const papers = [...document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *)')].filter((n) => !n.closest('[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]'));
    const paper = papers[papers.length - 1];
    const r = paper.getBoundingClientRect();
    const x = r.right - px;
    for (let y = r.top + r.height * 0.3; y < r.bottom - 20; y += 8) {
      const free = [-clearance, 0, clearance].every((dy) => {
        const hit = document.elementFromPoint(x, y + dy);
        return hit && paper.contains(hit) && !hit.closest('[data-element-id], button, a, input, textarea');
      });
      if (free) return { x, y };
    }
    return null;
  }, [inset, CONTROL_CLEARANCE_PX]);

async function findNote(page) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const id = await page.evaluate(() => {
      for (const paper of document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *)')) {
        if (!paper.dataset.pageId) continue;
        for (const el of paper.querySelectorAll('[data-element-type="note"]')) {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (hit?.closest('[data-element-id]')?.dataset.elementId === el.dataset.elementId) return el.dataset.elementId;
        }
      }
      return null;
    });
    if (id) return id;
    if (!(await turn(page, 'next'))) break;
  }
  return null;
}

async function expectNoTurn(page, before, what) {
  await page.waitForTimeout(SETTLE_MS);
  await waitForTurnEnd(page);
  assert.equal(await pageKeys(page), before, `${what} turned the page`);
}

async function run(page, input) {
  const label = input.kind;
  await pageBoxes(page);

  const id = await findNote(page);
  assert.ok(id, `${label}: no editable page with a note`);
  const note = page.locator(`[data-element-id="${id}"]`).first();
  const keys = await pageKeys(page);

  // Read mode: a tap on an element does not turn.
  const readBox = await note.boundingBox();
  await input.tap(centre(readBox).x, centre(readBox).y);
  await expectNoTurn(page, keys, `${label}: tapping an element`);

  await page.getByTestId('design-toggle').click();
  const start = await stableBox(note);
  const placed = await placeOnPage(note);

  // Design mode: a mouse drag on an unselected element only selects it. A finger swipe over it turns the page and selects nothing, its tap selects.
  const first = centre(start);
  if (input.kind === 'touch') {
    await input.drag(first, { x: first.x - SWIPE_PX, y: first.y });
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    assert.notEqual(await pageKeys(page), keys, `${label}: a swipe over an unselected element did not turn the page`);
    assert.equal(await page.getByTestId('item-tag').count(), 0, `${label}: a swipe selected an element`);
    assert.ok(await turn(page, 'prev'), `${label}: could not turn back`);
    assert.equal(await pageKeys(page), keys, `${label}: turning back shows another page`);
    await input.tap(first.x, first.y);
  } else await input.drag(first, { x: first.x + DRAG_DELTA.x, y: first.y + DRAG_DELTA.y });
  await page.waitForTimeout(RESCALE_WAIT_MS);
  const unmoved = movedOnPage(placed, await placeOnPage(note));
  assert.ok(Math.abs(unmoved.x) <= STILL_PX && Math.abs(unmoved.y) <= STILL_PX, `${label}: dragging an unselected note moved it by ${JSON.stringify(unmoved)}`);
  await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
  await expectNoTurn(page, keys, `${label}: dragging an unselected element`);
  const from = centre(await stableBox(note));
  await input.drag(from, { x: from.x + DRAG_DELTA.x, y: from.y + DRAG_DELTA.y });
  await page.waitForTimeout(SETTLE_MS);
  const moved = movedOnPage(placed, await placeOnPage(note));
  assert.ok(Math.abs(moved.x - DRAG_DELTA.x) <= DRAG_TOLERANCE_PX && Math.abs(moved.y - DRAG_DELTA.y) <= DRAG_TOLERANCE_PX, `${label}: dragging the selected note moved it by ${JSON.stringify(moved)}, expected about ${JSON.stringify(DRAG_DELTA)}`);
  await expectNoTurn(page, keys, `${label}: dragging a selected element`);

  // With a selection, a swipe on empty paper only deselects.
  const spot = await emptyPaperSpot(page);
  assert.ok(spot, `${label}: no empty paper`);
  await input.drag(spot, { x: spot.x - SWIPE_PX, y: spot.y });
  await expectNoTurn(page, keys, `${label}: a swipe on empty paper while an element was selected`);
  await page.getByTestId('item-tag').waitFor({ state: 'detached', timeout: LIMITS.waitMs });

  // Editing a note: pressing and dragging next to it never turns.
  await page.waitForTimeout(RESCALE_WAIT_MS);
  const now = await stableBox(note);
  await input.doubleTap(centre(now).x, centre(now).y);
  const area = note.locator('textarea').first();
  await area.waitFor({ timeout: LIMITS.waitMs });
  const next = await emptyPaperSpot(page);
  assert.ok(next, `${label}: no empty paper`);
  await area.focus();
  await input.drag(next, { x: next.x - SWIPE_PX, y: next.y });
  await expectNoTurn(page, keys, `${label}: a swipe on paper while a note was being edited`);
  await page.keyboard.press('Escape');

  // Nothing selected, nothing edited: a drag on empty paper turns, with a finger or a mouse; a mouse click there does not.
  await page.mouse.move(0, 0);
  const free = await emptyPaperSpot(page);
  if (input.kind === 'mouse') {
    await input.tap(free.x, free.y);
    await expectNoTurn(page, keys, 'mouse: a click on empty paper');
    await page.waitForTimeout(RESCALE_WAIT_MS);
  }
  await input.drag(free, { x: free.x - SWIPE_PX, y: free.y });
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.notEqual(await pageKeys(page), keys, `${label}: a drag on empty paper did not turn the page`);

  if (input.kind === 'touch') {
    const before = await pageKeys(page);
    const edge = (await outerEdgeSpot(page, EDGE_INSETS_PX[0])) ?? (await outerEdgeSpot(page, EDGE_INSETS_PX[1]));
    assert.ok(edge, 'touch: no empty paper at the outer edge');
    await input.tap(edge.x, edge.y);
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    assert.notEqual(await pageKeys(page), before, 'touch: a tap on empty paper at the outer edge did not turn the page');
  }
}

async function withRestore(page, input) {
  const saves = watchSaves(page);
  const before = await bookState(page);
  let failure = null;
  try {
    await run(page, input);
  } catch (error) {
    failure = error;
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await undoAll(page);
    await settled(page, saves);
  }
  await assertBookRestored(page, before);
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await openBook(page, baseUrl);
    await withRestore(page, mouseInput(page));
    return;
  }
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  try {
    await openBook(phone, baseUrl);
    await withRestore(phone, touchInput(phone, await context.newCDPSession(phone)));
  } finally {
    await context.close();
  }
}
