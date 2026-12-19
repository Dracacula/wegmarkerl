import assert from 'node:assert/strict';
import { LIMITS, MOBILE_SIZE, openBook, pageBoxes, turn, waitForTurnEnd } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const NEAR_PX = 72;
const NEAR_PROBE_PX = 40;
const FAR_PROBE_PX = 150;
const FADE_WAIT_MS = 320;
const SETTLE_MS = 300;
const TRACK_TOLERANCE_PX = 3;
const TAB_LIMIT = 60;
const SWIPE_PX = 220;
const DRAG_STEPS = 10;
const STEP_MS = 16;
const SPOT_GRID = 14;
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const NEXT = 'book-turn-next';
const pause = (ms = STEP_MS) => new Promise((resolve) => setTimeout(resolve, ms));
const pageKeys = (page) =>
  page.locator('[data-testid="book-page"]').evaluateAll((nodes, layers) => nodes.filter((n) => !n.closest(layers)).map((n) => n.dataset.pageKey).join('|'), TURN_LAYERS);

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

const rightLeaf = async (page) => {
  const box = await page.getByTestId('book-leaf-right').boundingBox();
  assert.ok(box, 'no right leaf');
  return box;
};

/** What a reader sees: drawn (opacity 1) and the topmost thing under its centre. */
async function arrowState(page, id) {
  await page.waitForTimeout(FADE_WAIT_MS);
  return page.evaluate((testId) => {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    if (!el) return { present: false };
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { present: true, opacity: Number(getComputedStyle(el).opacity), hittable: !!hit && (hit === el || el.contains(hit)), box: { x: r.x, y: r.y, width: r.width, height: r.height } };
  }, id);
}

async function expectHidden(page, label) {
  const s = await arrowState(page, NEXT);
  assert.ok(!s.present || (s.opacity === 0 && !s.hittable), `${label}: the turn arrow is drawn (${JSON.stringify(s)})`);
}

async function expectShown(page, label) {
  const s = await arrowState(page, NEXT);
  assert.ok(s.present && s.opacity === 1 && s.hittable, `${label}: the turn arrow is not shown (${JSON.stringify(s)})`);
  return s;
}

async function toSpread(page) {
  for (let i = 0; i < LIMITS.maxTurns; i += 1) {
    if ((await page.getByTestId('book-leaf-left').count()) > 0 && (await page.getByTestId(NEXT).count()) > 0) return;
    assert.ok(await turn(page, 'next'), 'no open spread in the book');
  }
}

async function desktop(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  await page.getByTestId('book-cover').waitFor({ timeout: LIMITS.waitMs });
  await toSpread(page);
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  const leaf = await rightLeaf(page);
  const edgeX = leaf.x + leaf.width;
  const midY = leaf.y + leaf.height / 2;

  await page.mouse.move(leaf.x + leaf.width / 2, midY);
  await expectHidden(page, 'at rest');
  await shot('hidden');

  await page.mouse.move(edgeX - NEAR_PX + 4, midY, { steps: 4 });
  await expectShown(page, `${NEAR_PX - 4} px from the edge`);
  await page.mouse.move(edgeX - NEAR_PX - 8, midY, { steps: 4 });
  await expectHidden(page, `${NEAR_PX + 8} px from the edge`);
  await page.mouse.move(edgeX - FAR_PROBE_PX, midY, { steps: 4 });
  await expectHidden(page, `${FAR_PROBE_PX} px from the edge`);

  await page.mouse.move(edgeX - NEAR_PROBE_PX, midY, { steps: 4 });
  await expectShown(page, 'near the edge');
  await shot('near');
  const high = leaf.y + leaf.height * 0.3;
  await page.mouse.move(edgeX - NEAR_PROBE_PX, high, { steps: 6 });
  const tracked = await expectShown(page, 'near the edge, moved up');
  assert.ok(Math.abs(tracked.box.y + tracked.box.height / 2 - high) <= TRACK_TOLERANCE_PX, `the arrow did not follow the pointer: centre ${tracked.box.y + tracked.box.height / 2}, pointer ${high}`);
  const lowest = leaf.y + leaf.height - 2;
  await page.mouse.move(edgeX - NEAR_PROBE_PX, lowest, { steps: 6 });
  const clamped = await expectShown(page, 'near the bottom');
  assert.ok(clamped.box.y + clamped.box.height <= leaf.y + leaf.height, 'the arrow left the page at the bottom');

  await setTheme(page, true);
  await page.mouse.move(edgeX - NEAR_PROBE_PX, midY, { steps: 4 });
  await expectShown(page, 'dark mode');
  await shot('near-dark');
  await setTheme(page, false);

  assert.equal(await page.locator('[data-testid="book-leaf-right"] [style*="clip-path"]').count(), 0, 'a corner curl is still drawn');

  const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const live = await expectShown(page, 'before the click');
  const before = await pageKeys(page);
  await page.mouse.move(center(live.box).x, center(live.box).y);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await shot('pressed');
  await page.mouse.up();
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.notEqual(await pageKeys(page), before, 'clicking the turn arrow did not turn the page');

  // Keyboard: Tab reaches the arrow while the pointer is elsewhere, and it is drawn while focused.
  await page.mouse.move(leaf.x + leaf.width / 2, midY);
  await page.evaluate(() => document.activeElement?.blur());
  let focused = false;
  for (let i = 0; i < TAB_LIMIT && !focused; i += 1) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate((id) => document.activeElement?.dataset?.testid === id, NEXT);
  }
  assert.ok(focused, 'Tab never reached the turn arrow');
  await expectShown(page, 'keyboard focus');
  await shot('focus');
  await page.evaluate(() => document.activeElement?.blur());

  // An element selected in design mode keeps the arrow away.
  await page.getByTestId('design-toggle').click();
  try {
    const spot = await page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-testid="book-page"] [data-element-id]')) {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (hit?.closest('[data-element-id]') === el && r.width > 20) return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }
      return null;
    });
    assert.ok(spot, 'no element to select on this spread');
    await page.mouse.click(spot.x, spot.y);
    await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
    const now = await rightLeaf(page);
    await page.mouse.move(now.x + now.width - NEAR_PROBE_PX, now.y + now.height / 2, { steps: 4 });
    await expectHidden(page, 'with an element selected');
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await page.getByTestId('design-toggle').click().catch(() => {});
  }
}

function touchPointer(cdp) {
  let clock = Date.now() / 1000;
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  return async (from, to) => {
    await send('touchStart', from.x, from.y);
    for (let i = 1; i <= DRAG_STEPS; i += 1) {
      await pause();
      await send('touchMove', from.x + ((to.x - from.x) * i) / DRAG_STEPS, from.y + ((to.y - from.y) * i) / DRAG_STEPS);
    }
    await send('touchEnd', to.x, to.y);
  };
}

async function phone(page, baseUrl) {
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const p = await context.newPage();
  const swipe = touchPointer(await context.newCDPSession(p));
  try {
    await openBook(p, baseUrl);
    for (let i = 0; i < LIMITS.maxTurns && (await p.getByTestId('book-page').count()) === 0; i += 1) await turn(p, 'next');
    await pageBoxes(p);
    assert.equal(await p.getByTestId('book-turn-next').count(), 0, 'the turn arrow is rendered on a touch device');
    assert.equal(await p.getByTestId('book-turn-prev').count(), 0, 'the turn arrow is rendered on a touch device');
    const before = await pageKeys(p);
    const spot = await p.evaluate((grid) => {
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
    }, SPOT_GRID);
    assert.ok(spot, 'no empty paper to swipe on');
    await swipe(spot, { x: spot.x - SWIPE_PX, y: spot.y });
    await waitForTurnEnd(p);
    await p.waitForTimeout(SETTLE_MS);
    assert.notEqual(await pageKeys(p), before, 'a touch swipe did not turn the page');
  } finally {
    await context.close();
  }
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) await desktop(page, baseUrl, shot);
  else await phone(page, baseUrl);
}
