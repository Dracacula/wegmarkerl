import assert from 'node:assert/strict';
import { LIMITS, openBook, testId } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const MIN_HIT_PX = 44;
const SETTLE_MS = 300;
const TURN_SETTLE_MS = 1000;
const APP_HEADER = 'header:not([data-testid="phone-header"])';
const BAR_CONTROLS = ['read-toggle', 'design-toggle', 'design-undo', 'design-redo', 'share-open', 'design-done'];
const PAGE_MENU_ITEMS = ['page-change-layout', 'page-duplicate', 'page-move-earlier', 'page-move-later', 'page-delete'];

async function openOwnChapter(page, baseUrl) {
  const trips = await page.evaluate(async () => (await (await fetch('/api/atlas/journal', { credentials: 'include' })).json()).trips);
  const trip = trips.find((candidate) => candidate.activeChapter && candidate.role === 'Owner');
  assert.ok(trip, 'demo precondition: no owned trip with a chapter');
  await openBook(page, baseUrl, `/journal/${trip.tripId}`);
  await page.getByTestId('book-page').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
}

async function hitSizes(page) {
  return page.locator('[data-testid="phone-header"] button:visible').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      const extension = getComputedStyle(node, '::before');
      const reach = extension.position === 'absolute' ? { width: parseFloat(extension.width) || 0, height: parseFloat(extension.height) || 0 } : { width: 0, height: 0 };
      return { name: node.getAttribute('data-testid') || node.getAttribute('aria-label'), width: Math.max(rect.width, reach.width), height: Math.max(rect.height, reach.height) };
    })
  );
}

async function hitRects(page) {
  return page.locator('[data-testid="phone-header"] button:visible').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      const extension = getComputedStyle(node, '::before');
      const grow = (value) => (extension.position === 'absolute' ? Math.max(0, -(parseFloat(value) || 0)) : 0);
      return { name: node.getAttribute('data-testid') || node.getAttribute('aria-label'), left: rect.left - grow(extension.left), right: rect.right + grow(extension.right) };
    })
  );
}

async function phone(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  await openOwnChapter(page, baseUrl);
  await page.getByTestId('phone-header').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.locator(APP_HEADER).count(), 1, 'the app header is missing in Read mode on the phone');

  await testId(page, 'design-toggle').click();
  await page.getByTestId('design-done').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.locator(APP_HEADER).count(), 0, 'the app header still shows above the phone design bar');
  assert.equal(await page.getByTestId('phone-header').count(), 1, 'more than one phone bar');

  for (const id of BAR_CONTROLS) assert.equal(await page.getByTestId('phone-header').getByTestId(id).count(), 1, `${id} is not in the phone design bar`);
  assert.equal(await page.getByTestId('phone-header').getByRole('status').count(), 1, 'the saved status is not in the phone design bar');
  assert.equal(await page.getByTestId('page-menu').count(), 1, 'the page menu is not in the page strip');
  assert.equal(await page.getByTestId('phone-header').getByTestId('page-menu').count(), 0, 'the page menu is still in the bar');
  const small = (await hitSizes(page)).filter((item) => item.width < MIN_HIT_PX - 0.5 || item.height < MIN_HIT_PX - 0.5);
  assert.deepEqual(small, [], `phone design bar controls under ${MIN_HIT_PX} px: ${JSON.stringify(small)}`);
  const rects = (await hitRects(page)).sort((a, b) => a.left - b.left);
  const overlaps = rects.slice(1).filter((item, index) => item.left < rects[index].right - 0.5).map((item, index) => `${rects[index].name}/${item.name}`);
  assert.deepEqual(overlaps, [], 'phone design bar touch targets overlap');
  for (const id of ['read-toggle', 'design-toggle']) {
    const label = page.getByTestId('phone-header').getByTestId(id);
    assert.ok((await label.innerText()).trim().length > 0 && (await label.locator('span').first().boundingBox())?.width > 0, `${id} shows no visible label (d3 shows Read | Design)`);
  }
  const overflow = await page.getByTestId('phone-header').evaluate((bar) => bar.scrollWidth - bar.clientWidth);
  assert.ok(overflow <= 0, `the phone design bar overflows by ${overflow} px`);
  await page.mouse.move(2, 2);
  await shot('phone-design-bar');

  const day = page.getByTestId('page-strip').getByRole('button', { name: /^Day \d/ }).first();
  await day.click();
  await day.and(page.locator('[aria-current="page"]')).waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(TURN_SETTLE_MS);
  await page.getByTestId('page-strip').getByTestId('page-menu').click();
  await page.getByRole('menu').waitFor({ timeout: LIMITS.waitMs });
  const shown = await page.getByRole('menuitem').evaluateAll((nodes) => nodes.map((node) => node.querySelector('[data-testid]')?.dataset.testid));
  assert.deepEqual(PAGE_MENU_ITEMS.filter((id) => !shown.includes(id)), [], `page menu items missing, shown: ${shown}`);
  await shot('phone-page-menu');
  await page.keyboard.press('Escape');

  await testId(page, 'read-toggle').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.locator(APP_HEADER).count(), 1, 'the app header did not return after the switch');

  await testId(page, 'design-toggle').click();
  await page.getByTestId('design-done').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.locator(APP_HEADER).count(), 1, 'the app header did not return after Done');
}

async function desktop(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  await openOwnChapter(page, baseUrl);
  await page.getByTestId('desk-switch').waitFor({ timeout: LIMITS.waitMs });
  await testId(page, 'design-toggle').click();
  await page.getByTestId('design-done').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.locator(APP_HEADER).count(), 1, 'the desk top bar is gone');
  assert.equal(await page.getByTestId('phone-header').count(), 0, 'the phone bar shows on the desk');
  for (const id of ['desk-switch', 'share-open', 'design-done']) assert.ok(await page.getByTestId(id).count(), `${id} is missing in the desk bar`);
  await shot('desk-design-bar');
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) await desktop(page, baseUrl, shot);
  else await phone(page, baseUrl, shot);
}
