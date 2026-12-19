import assert from 'node:assert/strict';
import { LIMITS, MOBILE_SIZE, openBook, testId } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const MIN_HIT_PX = 44;
const SETTLE_MS = 300;
const DESIGN_ORDER = ['status', 'history', 'separator', 'share', 'done'];
const APP_HEADER = 'header:not([data-testid="phone-header"])';

const api = (page, path) =>
  page.evaluate(async (url) => (await fetch(url, { credentials: 'include' })).json(), path);

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
  await page.waitForTimeout(SETTLE_MS);
}

async function openOwnChapter(page, baseUrl) {
  const { trips } = await api(page, '/api/atlas/journal');
  const trip = trips.find((candidate) => candidate.activeChapter && candidate.role === 'Owner');
  assert.ok(trip, 'demo precondition: no owned trip with a chapter');
  await openBook(page, baseUrl, `/journal/${trip.tripId}`);
  await page.getByTestId('book-page').first().waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('share-open').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
}

const foldIds = (page) => page.getByTestId('desk-actions').evaluate((group) => [...group.querySelectorAll('[data-fold-item]')].filter((node) => node.getBoundingClientRect().width > 0).map((node) => node.dataset.foldItem));
const navButtons = (page) => page.locator(`${APP_HEADER} button[aria-pressed]`).count();
const focused = (page, id) => page.getByTestId(id).evaluate((node) => node === document.activeElement);

async function desktop(page, baseUrl, shot) {
  await openOwnChapter(page, baseUrl);

  assert.ok((await foldIds(page)).includes('quickAdd'), 'Read mode lost Quick add');
  assert.equal(await page.getByTestId('chapter-settings-open').count(), 0, 'a separate chapter settings button is still in the header');
  assert.ok((await navButtons(page)) >= 2, 'Atlas and Journal nav are missing in Read mode');

  await testId(page, 'design-toggle').click();
  await page.getByTestId('design-done').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.deepEqual(await foldIds(page), DESIGN_ORDER, 'design header order');
  assert.equal(await page.getByTestId('quick-add-open').count(), 0, 'Quick add is still in the design header');
  assert.equal((await testId(page, 'design-done').boundingBox()).width, 32, 'Done is wider than the 32 px green check');
  assert.equal(await navButtons(page), 0, 'Atlas and Journal nav show in Design mode');

  const x = async (selector) => (await page.locator(selector).first().boundingBox()).x;
  const status = await page.getByTestId('desk-actions').getByRole('status').first();
  assert.equal(await status.evaluate((node) => Boolean(node.closest('button'))), false, 'save status is a button');
  const xs = [await status.boundingBox().then((box) => box.x), await x('[data-testid="design-undo"]'), await x('[data-testid="design-redo"]'), await x('[data-fold-item="separator"] span'), await x('[data-testid="share-open"]'), await x('[data-testid="design-done"]')];
  assert.deepEqual([...xs].sort((a, b) => a - b), xs, `header items are not left to right in panel D order: ${xs}`);

  const title = (id) => testId(page, id).getAttribute('title');
  assert.match(await title('design-undo'), /Ctrl\+Z/, 'undo tooltip');
  assert.match(await title('design-redo'), /Ctrl\+Shift\+Z.*Ctrl\+Y/, 'redo tooltip');
  assert.equal(await testId(page, 'design-undo').evaluate((node) => node.getBoundingClientRect().height), 32, 'undo is not a 32 px pill');
  await page.mouse.move(2, 2);
  await shot('design-light');
  await setTheme(page, true);
  await shot('design-dark');
  await setTheme(page, false);

  await testId(page, 'share-open').click();
  const popover = page.getByTestId('share-popover');
  await popover.waitFor({ timeout: LIMITS.waitMs });
  const settings = popover.getByTestId('share-chapter-settings');
  await settings.waitFor({ timeout: LIMITS.waitMs });
  assert.ok(await settings.getByRole('switch').count(), 'the Share menu has no shared switch for the owner');
  await settings.scrollIntoViewIfNeeded();
  await page.waitForTimeout(SETTLE_MS);
  await shot('share-menu');

  await settings.getByTestId('chapter-fill-row').click();
  await page.getByTestId('fill-mode-card').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('fill-mode-done').click();
  await page.getByTestId('fill-mode-card').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'share-open', null, { timeout: LIMITS.waitMs });

  await testId(page, 'share-open').click();
  await popover.waitFor({ timeout: LIMITS.waitMs });
  await page.keyboard.press('Escape');
  await popover.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'share-open', null, { timeout: LIMITS.waitMs });
  assert.equal(await focused(page, 'share-open'), true, 'Escape did not return focus to Share');

  await testId(page, 'design-done').click();
  await page.getByTestId('quick-add-open').waitFor({ timeout: LIMITS.waitMs });
  assert.ok((await navButtons(page)) >= 2, 'Atlas and Journal nav did not return in Read mode');
}

const logoVisible = (page) => page.locator(`${APP_HEADER} a[href="/"]`).first().isVisible();

/** The book's own phone header: a control's hit area is its box or its ::before extension, whichever is larger. */
async function hitSizes(page) {
  return page.locator('[data-testid="phone-header"] button:visible').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      const extension = getComputedStyle(node, '::before');
      const extra = extension.position === 'absolute' ? { width: parseFloat(extension.width) || 0, height: parseFloat(extension.height) || 0 } : { width: 0, height: 0 };
      return { name: node.getAttribute('data-testid') || node.getAttribute('aria-label') || node.textContent?.trim() || node.tagName, width: Math.max(rect.width, extra.width), height: Math.max(rect.height, extra.height) };
    })
  );
}

async function phone(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  await page.getByTestId('phone-header').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await logoVisible(page), true, 'the logo mark is missing in Read mode on the phone');
  const readNav = await navButtons(page);
  assert.ok(readNav >= 2, 'Atlas and Journal nav are missing in Read mode on the phone');

  await testId(page, 'design-toggle').click();
  await page.getByTestId('design-done').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await logoVisible(page), false, 'the logo mark still shows in Design on the phone');
  assert.equal(await navButtons(page), 0, 'Atlas and Journal nav show in Design on the phone');
  const small = (await hitSizes(page)).filter((item) => item.width < MIN_HIT_PX || item.height < MIN_HIT_PX);
  assert.deepEqual(small, [], `phone header controls under ${MIN_HIT_PX} px in Design on the phone: ${JSON.stringify(small)}`);
  await shot('phone-design');

  await testId(page, 'design-done').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await logoVisible(page), true, 'the logo mark did not return in Read mode');
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) await desktop(page, baseUrl, shot);
  else await phone(page, baseUrl, shot);
}
