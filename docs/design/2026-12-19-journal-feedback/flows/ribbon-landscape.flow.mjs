import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, testId, waitForTurnEnd } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const LANDSCAPE_SIZE = { width: 844, height: 390 };
const MIN_HIT_PX = 44;
/** 60 % less the room kept free for the ribbon tails (2026-12-22). */
const LANDSCAPE_SHARE = 0.55;
const HEADER_MAX_PX = 44;
const SHEET_PX = 280;
const SWIPE_PX = 200;
const STEP_MS = 16;
const SWIPE_STEPS = 10;
const SETTLE_MS = 300;
/** The touch context is the flow's own, so ui-check's shooter cannot see it: its screenshots go here. */
const MIN_TAIL_PX = 24;
const SHOT_DIR = process.env.RIBBON_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-ribbon-landscape');
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const TOLERANCE = 1;

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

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
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) => nodes.filter((n) => !n.closest(layers)).map((n) => n.dataset.pageKey).join('|'), TURN_LAYERS);
const visiblePage = (page) => page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *):not([data-testid="book-turn"] *)').first();

/** The ribbon's band lies on today's page only, its tail shows on the way there. */
async function turnToToday(page, dayNumber) {
  assert.equal(await page.getByTestId('today-ribbon-label').count(), 0, 'the band is drawn on a page that is not today');
  assert.equal(await page.getByTestId('today-ribbon').count(), 1, 'the tail does not show on another page');
  for (let turns = 0; turns < LIMITS.maxTurns; turns += 1) {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    if ((await page.getByTestId('today-ribbon-label').count()) > 0) break;
  }
  const label = await page.getByTestId('today-ribbon-label').textContent();
  assert.match(label, new RegExp(`Today: Day ${dayNumber}\\b`), `the ribbon does not name today: ${label}`);
}

/** The tail below the page is a shortcut: pressable, on the screen, and it leaves the page's items alone. */
async function assertRibbonGeometry(page) {
  const tail = page.getByTestId('today-ribbon');
  const box = await tail.boundingBox();
  const pageBox = await visiblePage(page).boundingBox();
  assert.ok(box.width >= MIN_TAIL_PX && box.height >= MIN_TAIL_PX, `the ribbon tail takes a press on only ${box.width}x${box.height}`);
  const owner = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid]')?.dataset.testid, centre(box));
  assert.equal(owner, 'today-ribbon', `something lies over the ribbon tail: ${owner}`);
  assert.ok(await tail.evaluate((el) => !!el.closest('button')), 'the ribbon tail is not a button');
  assert.ok(box.y + box.height > pageBox.y + pageBox.height, 'the ribbon tail does not stick out below the page');
  assert.equal(await page.getByTestId('page-strip').count(), 0, 'the page strip is still drawn');
  assert.ok(box.y + box.height <= page.viewportSize().height + TOLERANCE, 'the ribbon tail target reaches below the screen');
  return box;
}

async function portrait(page, baseUrl, shot, touch, { tripId, dayNumber }) {
  await openBook(page, baseUrl, `/journal/${tripId}`);
  await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  const box = await assertRibbonGeometry(page);
  await shot('ribbon-portrait');

  const start = await pageKeys(page);
  await touch.swipe(centre(box), -SWIPE_PX);
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.notEqual(await pageKeys(page), start, 'a swipe that starts on the ribbon did not turn the page');
  await page.keyboard.press('ArrowLeft');
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);

  await touch.tap(centre(await page.getByTestId('today-ribbon').boundingBox()));
  await page.waitForTimeout(SETTLE_MS);
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.match(await page.getByTestId('today-ribbon-label').textContent(), new RegExp(`Today: Day ${dayNumber}\\b`), 'a tap on the tail did not open today');
  assert.equal(await page.getByTestId('today-ribbon').count(), 0, 'the ribbon is still a shortcut on its own page');
}

async function landscape(page, shot) {
  await page.setViewportSize(LANDSCAPE_SIZE);
  await page.waitForTimeout(SETTLE_MS);
  await testId(page, 'design-toggle').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.getByTestId('book').getAttribute('data-book-mode'), 'spread', 'the landscape phone does not show a spread');
  assert.equal(await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *):not([data-testid="book-turn"] *)').count() >= 2, true, 'the landscape book shows fewer than two pages');
  const frame = await page.getByTestId('book-frame').boundingBox();
  assert.ok(frame.width >= LANDSCAPE_SHARE * LANDSCAPE_SIZE.width - TOLERANCE, `the landscape book is ${Math.round(frame.width)} px wide, under ${LANDSCAPE_SHARE * 100} % of ${LANDSCAPE_SIZE.width}`);
  assert.ok(frame.y + frame.height <= LANDSCAPE_SIZE.height + TOLERANCE, 'the landscape book is clipped at the bottom');
  const header = await page.locator('header').first().boundingBox();
  assert.ok(header.height <= HEADER_MAX_PX + TOLERANCE, `the landscape top bar is ${header.height} px high`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the landscape page overflows horizontally');
  const tabs = await page.getByTestId('chapter-tab').evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim() ?? ''));
  assert.ok(tabs.length > 0 && tabs.every(Boolean), `chapter tabs lost their labels: ${JSON.stringify(tabs)}`);
  const tail = await page.locator('[data-testid="today-ribbon-band"], [data-testid="today-ribbon"]').first().boundingBox();
  assert.ok(tail.y + tail.height <= LANDSCAPE_SIZE.height + TOLERANCE, 'the ribbon tail falls off the bottom of the landscape screen');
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
  await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  await turnToToday(page, dayNumber);
  const band = await page.getByTestId('today-ribbon-band').boundingBox();
  const paper = await visiblePage(page).boundingBox();
  assert.ok(Math.abs(band.width - 13 * (paper.width / 492)) <= TOLERANCE * 2, `the desk ribbon is ${band.width} px wide`);
  assert.ok(band.y < paper.y && band.y + band.height > paper.y + paper.height, 'the desk ribbon does not run from above the page to below it');
  const frame = await page.getByTestId('book-frame').boundingBox();
  assert.ok(band.y + band.height > frame.y + frame.height, 'the desk ribbon tail no longer hangs below the book');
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
