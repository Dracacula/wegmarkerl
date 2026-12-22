import assert from 'node:assert/strict';
import { assertBookRestored, assertOpaque, bookState, LIMITS, openBook, settled, undoAll, waitForTurnEnd, watchSaves } from './book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const MIN_TRAY_WIDTH_RATIO = 0.9;
const DRAG_STEPS = 16;
const SETTLE_MS = 300;
const TRAY_GAP_PX = 2;
const QUICK_NOTE = 'Tray flow note';

const LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const pagesInView = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) =>
    nodes
      .filter((n) => !n.closest(layers))
      .map((n) => {
        const r = n.getBoundingClientRect();
        return { key: n.dataset.pageKey, pageId: n.dataset.pageId ?? null, kind: n.dataset.pageKind, count: n.querySelectorAll('[data-element-id]').length, left: r.left, top: r.top, width: r.width, height: r.height };
      }),
  LAYERS);

const elementTotal = async (page) => (await pagesInView(page)).reduce((sum, p) => sum + p.count, 0);
const box = async (page, id) => {
  const b = await page.getByTestId(id).first().boundingBox();
  assert.ok(b, `${id} has no box`);
  return b;
};

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

/** Turns forward until a page of an editable chapter that is a day page is on screen. */
async function findDayPage(page) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const here = await pagesInView(page);
    const day = here.find((p) => p.pageId && p.kind === 'day');
    if (day) return day;
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(LIMITS.settleMs);
  }
  return null;
}

async function enterDesign(page) {
  await page.getByTestId('design-toggle').click();
  await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
}

async function openTab(page, id) {
  await page.getByTestId(`tray-tab-${id}`).click();
  await page.getByTestId('tray-panel').waitFor({ timeout: LIMITS.waitMs });
}

async function journalFacts(page) {
  return page.evaluate(async () => {
    const res = await fetch('/api/atlas/journal', { credentials: 'include' });
    const { trips } = await res.json();
    return trips
      .filter((trip) => trip.activeChapter)
      .map((trip) => {
        const doc = JSON.parse(trip.activeChapter.documentJson);
        const elements = doc.pages.flatMap((p) => p.elements);
        return { tripId: trip.tripId, countries: trip.countries, maps: elements.filter((e) => e.type === 'map').length, stamps: elements.filter((e) => e.type === 'stamp').map((e) => e.countryCode) };
      });
  });
}

async function dragTile(page, tileId, to) {
  const from = await box(page, tileId);
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let i = 1; i <= DRAG_STEPS; i += 1) await page.mouse.move(start.x + ((to.x - start.x) * i) / DRAG_STEPS, start.y + ((to.y - start.y) * i) / DRAG_STEPS);
}

async function desktop(page, shot) {
  const day = await findDayPage(page);
  assert.ok(day, 'no day page of an editable chapter to design on');
  assert.equal(await page.getByTestId('quick-add-pad').count(), 0, 'the desk still holds a quick-add notepad');
  const headerButton = await box(page, 'quick-add-open');
  const deskBox = await box(page, 'book');
  assert.ok(headerButton.y + headerButton.height <= deskBox.y + TRAY_GAP_PX, 'the quick add is not in the app header above the desk');
  await shot('read-quick-add-header');

  await enterDesign(page);
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.getByTestId('quick-add-open').count(), 0, 'the quick add is still in the header while designing');
  await shot('design-header-actions');
  const tray = await box(page, 'tray');
  const designFrame = await box(page, 'book-frame');
  assert.equal(await page.getByTestId('tray').getAttribute('data-variant'), 'desk');
  assert.ok(tray.y >= designFrame.y + designFrame.height - TRAY_GAP_PX, `the tray (top ${tray.y}) is not below the book's bottom edge (${designFrame.y + designFrame.height})`);
  const tabs = page.getByRole('tab');
  assert.equal(await tabs.nth(0).getAttribute('data-testid'), 'tray-tab-layouts', 'the Layouts tab is not first');
  assert.equal(await tabs.nth(0).getAttribute('aria-selected'), 'true');
  assert.match((await tabs.nth(0).getAttribute('aria-label')) ?? '', /\d/, 'the Layouts tab is not titled for the day');
  await shot('design-tray-layouts');

  const startPressed = await page.locator('[data-testid^="layout-"][aria-pressed="true"]').evaluateAll((n) => n.map((x) => x.dataset.testid));
  const other = page.locator('[data-testid^="layout-"][aria-pressed="false"]').first();
  const otherId = await other.getAttribute('data-testid');
  await other.click();
  await page.waitForFunction((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true', otherId, { timeout: LIMITS.waitMs });
  await shot('design-tray-layout-applied');
  assert.equal(await page.locator('[data-testid^="layout-"]').first().getAttribute('data-testid'), otherId, 'the page’s layout is not listed first');
  assert.equal(await page.locator('[data-testid^="layout-"]').first().getAttribute('aria-pressed'), 'true', 'the page’s layout is not marked as selected');
  await shot('design-tray-layout-selected');
  await page.getByTestId('design-undo').click();
  await page.waitForFunction((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'false', otherId, { timeout: LIMITS.waitMs });
  assert.deepEqual(await page.locator('[data-testid^="layout-"][aria-pressed="true"]').evaluateAll((n) => n.map((x) => x.dataset.testid)), startPressed, 'undo did not restore the layout');

  await openTab(page, 'memories');
  await shot('design-tray-memories');
  const total = await elementTotal(page);
  await page.getByTestId('tray-item-note').click();
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await elementTotal(page), total + 1, 'tapping Note did not add one element');

  const target = (await pagesInView(page)).filter((p) => p.pageId && p.kind === 'day').pop();
  assert.ok(target, 'no day page on screen for the drag');
  await dragTile(page, 'tray-item-quote', { x: target.left + target.width * 0.5, y: target.top + target.height * 0.55 });
  assert.equal(await page.getByTestId('carried-clone').count(), 1, 'no carried card while dragging from the tray');
  await shot('design-tray-drag');
  await page.mouse.up();
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await elementTotal(page), total + 2, 'dropping Quote on a page did not add one element');
  assert.equal(await page.getByTestId('carried-clone').count(), 0, 'the carried card was left behind');

  await dragTile(page, 'tray-item-checklist', { x: 6, y: 6 });
  await page.mouse.up();
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await elementTotal(page), total + 2, 'a drop outside the book changed the page');

  await openTab(page, 'trip');
  const facts = await journalFacts(page);
  const hasMap = facts.some((f) => f.maps > 0);
  const map = page.getByTestId('tray-item-map');
  assert.equal((await map.getAttribute('aria-disabled')) === 'true', hasMap, 'the map item does not follow the map singleton rule');
  if (hasMap) assert.ok((await map.getAttribute('title'))?.length > 0, 'a disabled map item has no reason');
  await shot('design-tray-trip');
  await setTheme(page, true);
  await shot('design-tray-trip-dark');
  await openTab(page, 'decor');
  await shot('design-tray-decor-dark');
  await setTheme(page, false);

  await page.getByTestId('read-toggle').click();
  await page.getByTestId('quick-add-open').click();
  await page.getByTestId('quick-add-note').click();
  await page.getByTestId('quick-add-text').fill(QUICK_NOTE);
  await shot('quick-add-writing');
  await page.getByTestId('quick-add-submit').click();
  await page.getByTestId('quick-add').getByRole('status').filter({ hasText: /\S/ }).waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await page.getByTestId('design-toggle').getAttribute('aria-checked'), 'false', 'quick add entered design mode');
  assert.equal(await page.getByTestId('tray').count(), 0, 'quick add opened the tray');
  await shot('quick-add-added');
}

async function phone(page, shot) {
  const day = await findDayPage(page);
  assert.ok(day, 'no day page of an editable chapter to design on');
  await page.getByTestId('quick-add-open').click();
  const popover = page.locator('[data-radix-popper-content-wrapper] .atlas-popover');
  await popover.waitFor({ timeout: LIMITS.waitMs });
  await assertOpaque(page, popover, 'the quick add popover');
  const button = await box(page, 'quick-add-open');
  const popoverBox = await popover.boundingBox();
  assert.ok(popoverBox.y >= button.y + button.height - 1, 'the quick add popover is not below its header button');
  await shot('read-quick-add-popover');
  await page.keyboard.press('Escape');

  await enterDesign(page);
  const viewport = page.viewportSize();
  const tray = await box(page, 'tray');
  assert.equal(await page.getByTestId('tray').getAttribute('data-variant'), 'sheet');
  assert.ok(tray.width >= viewport.width * MIN_TRAY_WIDTH_RATIO, `the tray is ${tray.width}px wide on a ${viewport.width}px screen`);
  assert.ok(await page.getByTestId('tray-handle').isVisible(), 'the tray has no grab handle');
  const bottomNav = await page.locator('nav[aria-label]').evaluateAll((navs, vh) => navs.map((n) => n.getBoundingClientRect()).filter((r) => r.bottom >= vh - 1 && r.height > 0).map((r) => r.top), viewport.height);
  const floor = bottomNav.length > 0 ? Math.min(...bottomNav) : viewport.height;
  assert.ok(tray.y + tray.height >= floor - TRAY_GAP_PX * 4, `the tray (bottom ${tray.y + tray.height}) is not anchored at the bottom (${floor})`);
  assert.ok(tray.y + tray.height <= viewport.height + 1, 'the tray reaches below the screen');
  await shot('design-tray-phone-layouts');

  await openTab(page, 'memories');
  const total = await elementTotal(page);
  await page.getByTestId('tray-item-quote').click();
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await elementTotal(page), total + 1, 'tapping Quote did not add one element');
  assert.ok(await page.getByTestId('tray-tab-memories').locator('svg').isVisible(), 'the phone tabs have no icons');
  assert.equal(await page.getByTestId('tray-handle').getAttribute('aria-expanded'), 'false', 'the sheet does not start as one row');
  const oneRow = (await box(page, 'tray')).height;
  await shot('design-tray-phone-one-row');
  await setTheme(page, true);
  await shot('design-tray-phone-memories-dark');
  await setTheme(page, false);

  const groupTabs = page.locator('[role=tab]:not([data-testid="tray-tab-element"])');
  const tabsBefore = await groupTabs.count();
  assert.ok(tabsBefore >= 4, `the phone sheet shows only ${tabsBefore} group tabs`);
  await page.getByTestId('tray-handle').click();
  await page.waitForTimeout(SETTLE_MS);
  const full = await box(page, 'tray');
  assert.equal(await page.getByTestId('tray-handle').getAttribute('aria-expanded'), 'true');
  assert.ok(full.height > oneRow, `the pulled-up sheet (${full.height}px) is not taller than one row (${oneRow}px)`);
  assert.ok(full.y + full.height <= viewport.height + 1, 'the pulled-up sheet reaches below the screen');
  assert.equal(await groupTabs.count(), tabsBefore, 'the tabs vanished when the sheet was pulled up');
  const tiles = await page.locator('[data-tray-item]').evaluateAll((nodes) => new Set(nodes.map((n) => Math.round(n.getBoundingClientRect().top))).size);
  assert.ok(tiles > 1, 'the full group does not wrap onto several rows');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page scrolls sideways at the phone width');
  await shot('design-tray-phone-full-group');

  await page.getByTestId('tray-handle').click();
  await page.waitForTimeout(SETTLE_MS);
  assert.ok(Math.abs((await box(page, 'tray')).height - oneRow) < 2, 'the sheet did not go back to one row');
  await openTab(page, 'layouts');
  await shot('design-tray-phone-layouts-selected');
}

export default async function ({ page, baseUrl, viewport, shot }) {
  await openBook(page, baseUrl);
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
    if ((await page.getByTestId('design-toggle').getAttribute('aria-checked').catch(() => null)) !== 'true') await page.getByTestId('design-toggle').click().catch(() => {});
    await undoAll(page);
    await settled(page, saves);
  }
  await assertBookRestored(page, before);
  if (failure) throw failure;
}
