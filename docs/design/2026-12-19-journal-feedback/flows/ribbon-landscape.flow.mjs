import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, testId, waitForTurnEnd } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const LANDSCAPE_SIZE = { width: 844, height: 390 };
const MIN_HIT_PX = 44;
const EDGE_TAP_PX = 40;
const LANDSCAPE_SHARE = 0.6;
const HEADER_MAX_PX = 44;
const SHEET_PX = 280;
const PAGE_MARGIN_SHARE = 0.06;
const SWIPE_PX = 200;
const STEP_MS = 16;
const SWIPE_STEPS = 10;
const SETTLE_MS = 300;
/** The touch context is the flow's own, so ui-check's shooter cannot see it: its screenshots go here. */
const SHOT_DIR = process.env.RIBBON_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-ribbon-landscape');
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const TOLERANCE = 1;

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function touchPointer(cdp) {
  let clock = Date.now() / 1000;
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));
  return {
    async tap({ x, y }) {
      await send('touchStart', x, y);
      await pause();
      await send('touchEnd', x, y);
    },
    async swipe(from, dx) {
      await send('touchStart', from.x, from.y);
      for (let i = 1; i <= SWIPE_STEPS; i += 1) {
        await pause();
        await send('touchMove', from.x + (dx * i) / SWIPE_STEPS, from.y);
      }
      await send('touchEnd', from.x + dx, from.y);
    },
  };
}

async function todayTrip(page) {
  const { trips, today } = await page.evaluate(async () => (await fetch('/api/atlas/journal', { credentials: 'include' })).json());
  for (const trip of trips) {
    const day = (trip.days ?? []).find((candidate) => candidate.date === today);
    if (day && trip.activeChapter) return { tripId: trip.tripId, dayNumber: day.dayNumber };
  }
  assert.fail('demo precondition: no trip with a journal chapter covers today');
}

const pageKeys = (page) =>
  page.locator('[data-testid="book-page"]').evaluateAll((nodes, layers) => nodes.filter((n) => !n.closest(layers)).map((n) => n.dataset.pageKey).join('|'), TURN_LAYERS);
const visiblePage = (page) => page.locator('[data-testid="book-page"]:not([data-testid="book-turn"] *)').first();
const ribbonParts = (page) => page.locator('[data-testid^="today-ribbon"]');

/** The ribbon lies on today's page only: none on the way there, then turn until it shows. */
async function turnToToday(page, dayNumber) {
  assert.equal(await ribbonParts(page).count(), 0, 'a ribbon is drawn on a page that is not today');
  for (let turns = 0; turns < LIMITS.maxTurns; turns += 1) {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    if ((await page.getByTestId('today-ribbon-label').count()) > 0) break;
  }
  const label = await page.getByTestId('today-ribbon-label').textContent();
  assert.match(label, new RegExp(`Today: Day ${dayNumber}\\b`), `the ribbon does not name today: ${label}`);
}

/** In read mode the ribbon only marks the page: no control, nothing to focus. */
const assertInert = async (locator, what) => {
  const state = await locator.evaluate((el) => ({ control: !!el.closest('button, a') || !!el.querySelector('button, a'), cursor: getComputedStyle(el).cursor }));
  assert.ok(!state.control && state.cursor !== 'pointer', `${what} is still a control: ${JSON.stringify(state)}`);
};

async function assertRibbonGeometry(page) {
  const tail = page.getByTestId('today-ribbon');
  const box = await tail.boundingBox();
  const pageBox = await visiblePage(page).boundingBox();
  const third = pageBox.width / 3;
  assert.ok(box.x >= pageBox.x + third - TOLERANCE && box.x + box.width <= pageBox.x + 2 * third + TOLERANCE, 'the ribbon tail is not in the middle third of the page');
  assert.ok(box.x - pageBox.x >= EDGE_TAP_PX && pageBox.x + pageBox.width - (box.x + box.width) >= EDGE_TAP_PX, 'the ribbon tail reaches into an edge-tap zone');
  const owner = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid]')?.dataset.testid, centre(box));
  assert.equal(owner, 'today-ribbon', `something lies over the ribbon tail: ${owner}`);
  await assertInert(tail, 'the ribbon tail');

  const headButton = page.getByTestId('today-ribbon-head');
  assert.match(await headButton.innerText(), /today/i, 'the phone ribbon head is not the "Today" tab');
  await assertInert(headButton, 'the "Today" tab');
  const target = await headButton.boundingBox();
  const head = await headButton.locator('span').first().boundingBox();
  assert.ok(head.y < pageBox.y, 'the ribbon head does not peek over the page head edge');
  assert.ok(head.y + head.height - pageBox.y <= pageBox.width * PAGE_MARGIN_SHARE, 'the ribbon head reaches below the head margin');
  const elements = await page.locator('[data-testid="book-page"] [data-element-id]').evaluateAll((nodes) =>
    nodes.map((node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
  assert.deepEqual(elements.filter((rect) => overlaps(rect, target)), [], 'the ribbon head overlaps page content');
  assert.ok(box.y >= pageBox.y + pageBox.height - TOLERANCE, 'the ribbon tail target reaches into the page and can steal taps from its content');
  assert.equal(await page.getByTestId('page-strip').count(), 0, 'the page strip is still drawn');
  const viewport = page.viewportSize();
  assert.ok(box.y + box.height <= viewport.height + TOLERANCE, 'the ribbon tail target reaches below the screen');
  return box;
}

async function portrait(page, baseUrl, shot, touch, { tripId, dayNumber }) {
  await openBook(page, baseUrl, `/journal/${tripId}`);
  await page.getByTestId('book-page').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  await turnToToday(page, dayNumber);
  const box = await assertRibbonGeometry(page);
  await shot('ribbon-portrait');

  const here = await pageKeys(page);
  await touch.tap(centre(box));
  await page.waitForTimeout(SETTLE_MS);
  await waitForTurnEnd(page);
  assert.equal(await pageKeys(page), here, 'a tap on the ribbon turned the page');

  await touch.swipe(centre(box), -SWIPE_PX);
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.notEqual(await pageKeys(page), here, 'a swipe that starts on the ribbon did not turn the page');
  assert.equal(await ribbonParts(page).count(), 0, 'the ribbon followed to a page that is not today');
  await page.keyboard.press('ArrowLeft');
  await waitForTurnEnd(page);
}

async function landscape(page, shot) {
  await page.setViewportSize(LANDSCAPE_SIZE);
  await page.waitForTimeout(SETTLE_MS);
  await testId(page, 'design-toggle').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.getByTestId('book').getAttribute('data-book-mode'), 'spread', 'the landscape phone does not show a spread');
  assert.equal(await page.locator('[data-testid="book-page"]:not([data-testid="book-turn"] *)').count() >= 2, true, 'the landscape book shows fewer than two pages');
  const frame = await page.getByTestId('book-frame').boundingBox();
  assert.ok(frame.width >= LANDSCAPE_SHARE * LANDSCAPE_SIZE.width - TOLERANCE, `the landscape book is ${Math.round(frame.width)} px wide, under ${LANDSCAPE_SHARE * 100} % of ${LANDSCAPE_SIZE.width}`);
  assert.ok(frame.y + frame.height <= LANDSCAPE_SIZE.height + TOLERANCE, 'the landscape book is clipped at the bottom');
  const header = await page.locator('header').first().boundingBox();
  assert.ok(header.height <= HEADER_MAX_PX + TOLERANCE, `the landscape top bar is ${header.height} px high`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the landscape page overflows horizontally');
  const tabs = await page.getByTestId('chapter-tab').evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim() ?? ''));
  assert.ok(tabs.length > 0 && tabs.every(Boolean), `chapter tabs lost their labels: ${JSON.stringify(tabs)}`);
  await shot('landscape-read');

  await testId(page, 'design-toggle').click();
  await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  const tray = page.getByTestId('tray');
  await tray.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await tray.getAttribute('data-variant'), 'side', 'the landscape toolbox is not a side sheet');
  const sheet = await tray.boundingBox();
  const bar = await page.locator('header').first().boundingBox();
  assert.ok(sheet.x >= LANDSCAPE_SIZE.width - SHEET_PX - TOLERANCE, `the side sheet starts at ${sheet.x}, wider than ${SHEET_PX} px`);
  assert.ok(sheet.y <= bar.y + bar.height + TOLERANCE && sheet.y + sheet.height >= LANDSCAPE_SIZE.height - TOLERANCE, 'the side sheet does not span the height below the top bar');
  const designFrame = await page.getByTestId('book-frame').boundingBox();
  assert.ok(designFrame.x + designFrame.width <= sheet.x + TOLERANCE, 'the book runs under the side sheet');
  assert.ok(designFrame.y + designFrame.height <= LANDSCAPE_SIZE.height + TOLERANCE, 'the book is clipped by the bottom edge in design');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the landscape design page overflows horizontally');
  assert.equal(await page.getByTestId('tray-panel').evaluate((el) => getComputedStyle(el).overflowY), 'auto', 'the side sheet group does not scroll');
  assert.equal(await page.getByRole('tablist').evaluate((el) => getComputedStyle(el).overflowX), 'auto', 'the side sheet tabs do not scroll');
  await shot('landscape-design');

  await page.getByTestId('read-toggle').click();
  await testId(page, 'design-toggle').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.getByTestId('tray').count(), 0, 'the toolbox stayed after Done');
}

async function desktop(page, baseUrl, shot) {
  const { tripId, dayNumber } = await todayTrip(page);
  await openBook(page, baseUrl, `/journal/${tripId}`);
  await page.getByTestId('book-page').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  await turnToToday(page, dayNumber);
  const ribbon = page.getByTestId('today-ribbon');
  const strip = await page.getByTestId('today-ribbon-strip').boundingBox();
  const paper = await visiblePage(page).boundingBox();
  assert.ok(Math.abs(strip.width - 13 * (paper.width / 492)) <= TOLERANCE * 2, `the desk ribbon is ${strip.width} px wide`);
  await assertInert(ribbon, 'the desk ribbon tail');
  assert.ok(strip.y < paper.y && strip.y + strip.height > paper.y + paper.height, 'the desk ribbon does not run from above the page to below it');
  assert.equal(await page.getByTestId('today-ribbon-head').count(), 1, 'the desk ribbon has no head to press');
  const box = await ribbon.boundingBox();
  const frame = await page.getByTestId('book-frame').boundingBox();
  assert.ok(box.y + box.height > frame.y + frame.height, 'the desk ribbon tail no longer hangs below the book');
  await testId(page, 'design-toggle').click();
  await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  const tray = page.getByTestId('tray');
  assert.equal(await tray.getAttribute('data-variant'), 'desk', 'the desk toolbox changed its variant');
  assert.equal(await page.getByTestId('tray-dock').count(), 0, 'the desk toolbox docks to the side');
  const trayBox = await tray.boundingBox();
  const size = page.viewportSize();
  assert.ok(Math.abs(trayBox.y + trayBox.height - size.height) <= TOLERANCE * 2, 'the desk toolbox is not at the bottom');
  assert.ok(trayBox.width >= size.width - 2, 'the desk toolbox no longer spans the width');
  await shot('desktop-design');
  await page.getByTestId('read-toggle').click();
  await testId(page, 'design-toggle').waitFor({ timeout: LIMITS.waitMs });
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) return desktop(page, baseUrl, shot);
  const target = await todayTrip(page);
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  const cdp = await context.newCDPSession(phone);
  await mkdir(SHOT_DIR, { recursive: true });
  const shotPhone = (name) => phone.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
  try {
    await portrait(phone, baseUrl, shotPhone, touchPointer(cdp), target);
    await landscape(phone, shotPhone);
  } finally {
    await context.close();
  }
}
