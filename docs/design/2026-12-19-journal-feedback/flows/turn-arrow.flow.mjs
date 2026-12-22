import assert from 'node:assert/strict';
import { LIMITS, MOBILE_SIZE, openBook, pageBoxes, turn, waitForTurnEnd } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const CURL_SETTLE_MS = 320;
const SETTLE_MS = 300;
const TARGET_PX = 44;
const REST_PX = 12;
const HOVER_PX = 28;
const SIZE_TOLERANCE_PX = 1.5;
const TAB_LIMIT = 60;
const SWIPE_PX = 220;
const DRAG_STEPS = 10;
const STEP_MS = 16;
const SPOT_GRID = 14;
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const NEXT = 'book-turn-next';
const PREV = 'book-turn-prev';
const pause = (ms = STEP_MS) => new Promise((resolve) => setTimeout(resolve, ms));
const pageKeys = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) => nodes.filter((n) => !n.closest(layers)).map((n) => n.dataset.pageKey).join('|'), TURN_LAYERS);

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

/** What a reader sees: the press area, whether it is the topmost thing there, and how big the lifted paper is drawn. */
async function curlState(page, id) {
  await page.waitForTimeout(CURL_SETTLE_MS);
  return page.evaluate((testId) => {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    if (!el) return { present: false };
    const r = el.getBoundingClientRect();
    const paper = el.querySelector('span').getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { present: true, opacity: Number(getComputedStyle(el).opacity), hittable: !!hit && (hit === el || el.contains(hit)), drawn: paper.width, box: { x: r.x, y: r.y, width: r.width, height: r.height } };
  }, id);
}

async function expectCurl(page, id, label) {
  const s = await curlState(page, id);
  assert.ok(s.present && s.opacity === 1 && s.hittable, `${label}: the page curl is not shown (${JSON.stringify(s)})`);
  return s;
}

/** The curl sits in the bottom outer corner of its page. */
async function assertInCorner(page, id, side, label) {
  const { box } = await expectCurl(page, id, label);
  const leaf = await page.getByTestId(`book-leaf-${side}`).boundingBox();
  const outer = side === 'right' ? leaf.x + leaf.width - (box.x + box.width) : box.x - leaf.x;
  assert.ok(Math.abs(outer) <= SIZE_TOLERANCE_PX && Math.abs(leaf.y + leaf.height - (box.y + box.height)) <= SIZE_TOLERANCE_PX, `${label}: the curl is not in the bottom outer corner`);
  assert.ok(Math.abs(box.width - TARGET_PX) <= SIZE_TOLERANCE_PX && Math.abs(box.height - TARGET_PX) <= SIZE_TOLERANCE_PX, `${label}: the curl's press area is ${box.width} x ${box.height}`);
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
  await assertInCorner(page, NEXT, 'right', 'next curl at rest');
  await assertInCorner(page, PREV, 'left', 'previous curl at rest');
  const rest = await curlState(page, NEXT);
  assert.ok(Math.abs(rest.drawn - REST_PX) <= SIZE_TOLERANCE_PX, `at rest the curl is ${rest.drawn}px, expected ${REST_PX}`);
  await shot('rest');

  const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await page.mouse.move(center(rest.box).x, center(rest.box).y, { steps: 4 });
  const hovered = await curlState(page, NEXT);
  assert.ok(hovered.drawn > rest.drawn && hovered.drawn <= HOVER_PX + SIZE_TOLERANCE_PX, `hover draws the curl ${hovered.drawn}px after ${rest.drawn}px`);
  await shot('hover');

  await setTheme(page, true);
  await expectCurl(page, NEXT, 'dark mode');
  await shot('hover-dark');
  await setTheme(page, false);

  // The outer page edge away from the corner is plain paper: no button follows the pointer there.
  await page.mouse.move(edgeX - 20, midY, { steps: 4 });
  const away = await curlState(page, NEXT);
  assert.ok(Math.abs(away.box.y - rest.box.y) <= SIZE_TOLERANCE_PX && Math.abs(away.drawn - rest.drawn) <= SIZE_TOLERANCE_PX, 'the curl left its corner when the pointer neared the edge');

  const before = await pageKeys(page);
  await page.mouse.move(center(away.box).x, center(away.box).y);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await shot('pressed');
  await page.mouse.up();
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.notEqual(await pageKeys(page), before, 'clicking the page curl did not turn the page');

  // Keyboard: Tab reaches the curl while the pointer is elsewhere, and it lifts while focused.
  await page.mouse.move(leaf.x + leaf.width / 2, midY);
  await page.evaluate(() => document.activeElement?.blur());
  let focused = false;
  for (let i = 0; i < TAB_LIMIT && !focused; i += 1) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate((id) => document.activeElement?.dataset?.testid === id, NEXT);
  }
  assert.ok(focused, 'Tab never reached the page curl');
  assert.ok((await expectCurl(page, NEXT, 'keyboard focus')).drawn > REST_PX + SIZE_TOLERANCE_PX, 'the focused curl did not lift');
  await shot('focus');
  await page.evaluate(() => document.activeElement?.blur());

  // An element selected in design mode owns the corner: the curl takes no press.
  await page.getByTestId('design-toggle').click();
  try {
    const spot = await page.evaluate(() => {
      for (const el of document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *) [data-element-id]')) {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (hit?.closest('[data-element-id]') === el && r.width > 20) return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }
      return null;
    });
    assert.ok(spot, 'no element to select on this spread');
    await page.mouse.click(spot.x, spot.y);
    await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
    const curl = await curlState(page, NEXT);
    assert.ok(curl.present && !curl.hittable, `with an element selected the curl still takes presses (${JSON.stringify(curl)})`);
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
    for (let i = 0; i < LIMITS.maxTurns && (await p.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').count()) === 0; i += 1) await turn(p, 'next');
    await pageBoxes(p);
    await p.getByTestId('book-turn-next').waitFor({ timeout: LIMITS.waitMs });
    assert.equal(await p.getByTestId('book-turn-prev').count(), 1, 'the previous page curl is missing on a touch device');
    const before = await pageKeys(p);
    const spot = await p.evaluate((grid) => {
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
