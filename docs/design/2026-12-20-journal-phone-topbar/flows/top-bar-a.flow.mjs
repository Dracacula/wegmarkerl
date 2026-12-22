import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, testId } from '../../2026-12-17-journal-book-v2/flows/book.mjs';
import { openOwnChapter } from './pageSheet.mjs';

const PHONE_MAX_WIDTH = 600;
const SHOT_DIR = process.env.TOP_BAR_A_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-top-bar-a');
const SETTLE_MS = 300;
const NARROW_SIZE = Object.freeze({ width: 320, height: 640 });
const BAR_HEIGHT = 56;
const MIN_HIT_PX = 44;
const SLACK = 0.5;
const BOOK_TOP_MAX = 64;
const NARROW_LOGO_MIN = 360;
const READ_ORDER = ['app-logo', 'read-toggle', 'design-toggle', 'quick-add-open', 'page-counter', 'phone-menu'];
const DESIGN_ORDER = ['app-logo', 'read-toggle', 'design-toggle', 'design-undo', 'design-redo', 'page-counter', 'phone-menu'];

const shooter = (page) => async (name) => {
  await mkdir(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
};

async function touchPage(page, options) {
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, hasTouch: true, isMobile: true, ...options });
  return { context, touch: await context.newPage() };
}

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
  await page.waitForTimeout(SETTLE_MS);
}

/** A control's touch target is its box grown by its ::before extension. */
const targets = (page) =>
  page.getByTestId('phone-header').evaluate((bar) =>
    [...bar.querySelectorAll('button, a')]
      .filter((node) => node.getBoundingClientRect().width > 0)
      .map((node) => {
        const rect = node.getBoundingClientRect();
        const before = getComputedStyle(node, '::before');
        const grow = (value) => (before.position === 'absolute' ? Math.max(0, -(parseFloat(value) || 0)) : 0);
        const left = rect.left - grow(before.left);
        const right = rect.right + grow(before.right);
        const top = rect.top - grow(before.top);
        const bottom = rect.bottom + grow(before.bottom);
        return { id: node.getAttribute('data-testid') || node.getAttribute('aria-label'), left, right, top, bottom, width: right - left, height: bottom - top };
      })
  );

async function assertBar(page, order, label, width) {
  const bar = await page.getByTestId('phone-header').boundingBox();
  assert.equal(await page.getByTestId('phone-header').count(), 1, `${label}: more than one phone bar`);
  assert.equal(await page.locator('header:not([data-testid="phone-header"]):not([data-testid="book-parked"] *)').count(), 0, `${label}: an app header shows above the bar`);
  assert.ok(Math.abs(bar.height - BAR_HEIGHT) <= SLACK && bar.y <= SLACK, `${label}: the bar is ${bar.height} px high at y ${bar.y}, not ${BAR_HEIGHT} px at the top`);
  const items = await targets(page);
  const expected = width < NARROW_LOGO_MIN ? order.filter((id) => id !== 'app-logo') : order;
  const ids = items.map((item) => item.id).filter((id) => order.includes(id));
  assert.deepEqual(ids, expected, `${label}: bar items out of order: ${ids}`);
  for (const item of items) {
    assert.ok(item.left >= -SLACK && item.right <= width + SLACK, `${label}: ${item.id} reaches outside the screen (${item.left}-${item.right})`);
    assert.ok(item.height >= MIN_HIT_PX - SLACK, `${label}: ${item.id} is ${item.height} px high`);
    if (item.id !== 'read-toggle' && item.id !== 'design-toggle') assert.ok(item.width >= MIN_HIT_PX - SLACK, `${label}: ${item.id} is ${item.width} px wide`);
  }
  const sorted = [...items].sort((a, b) => a.left - b.left);
  for (let index = 1; index < sorted.length; index += 1) assert.ok(sorted[index].left >= sorted[index - 1].right - SLACK, `${label}: ${sorted[index - 1].id} and ${sorted[index].id} overlap`);
  const overflow = await page.getByTestId('phone-header').evaluate((node) => node.scrollWidth - node.clientWidth);
  assert.ok(overflow <= SLACK, `${label}: the bar overflows by ${overflow} px`);
  return bar;
}

async function openMenu(page) {
  await testId(page, 'phone-menu').click();
  const sheet = page.getByTestId('phone-menu-sheet');
  await sheet.waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  return sheet;
}

async function closeMenu(page) {
  await page.keyboard.press('Escape');
  await page.getByTestId('phone-menu-sheet').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
}

async function toDesign(page) {
  await testId(page, 'design-toggle').click();
  await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
}

async function english(page, baseUrl) {
  const shot = shooter(page);
  await openBook(page, baseUrl);
  await openOwnChapter(page, baseUrl);
  await page.getByTestId('phone-header').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);

  const bar = await assertBar(page, READ_ORDER, 'read', MOBILE_SIZE.width);
  assert.equal(await page.getByTestId('phone-header').locator('small, b, h1, h2').count(), 0, 'the bar carries a title');
  assert.equal(await testId(page, 'phone-menu').getAttribute('aria-label'), 'Menu', 'the menu button is not named Menu');
  const pageTop = await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').first().boundingBox();
  assert.ok(bar.y + bar.height <= BOOK_TOP_MAX, `the bar ends at ${bar.y + bar.height} px, past ${BOOK_TOP_MAX}`);
  console.log(`book top: bar bottom ${bar.y + bar.height} px, first page y ${Math.round(pageTop.y)} px`);
  await page.mouse.move(2, 2);
  await shot('read-bar');

  const sheet = await openMenu(page);
  for (const id of ['phone-menu-share', 'phone-menu-chapter-settings', 'phone-menu-open-trip', 'phone-menu-atlas', 'phone-menu-journal', 'phone-menu-settings']) {
    assert.ok(await page.getByTestId(id).isVisible(), `the menu sheet lacks ${id}`);
  }
  const box = await sheet.boundingBox();
  assert.ok(box.y + box.height >= MOBILE_SIZE.height - SLACK, 'the menu is not a bottom sheet');
  await shot('menu-sheet');
  await setTheme(page, true);
  await shot('menu-sheet-dark');
  await setTheme(page, false);

  await page.getByTestId('phone-menu-share').click();
  await page.getByTestId('share-sheet').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('phone-menu-sheet').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await shot('share-from-menu');
  await page.keyboard.press('Escape');
  await page.getByTestId('share-sheet').waitFor({ state: 'detached', timeout: LIMITS.waitMs });

  await openMenu(page);
  await page.getByTestId('phone-menu-chapter-settings').click();
  await page.getByTestId('chapter-settings-sheet').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('phone-menu-sheet').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await page.keyboard.press('Escape');
  await page.getByTestId('chapter-settings-sheet').waitFor({ state: 'detached', timeout: LIMITS.waitMs });

  await openMenu(page);
  await page.getByTestId('phone-menu-settings').click();
  await page.getByRole('menu').waitFor({ timeout: LIMITS.waitMs });
  await shot('settings-from-menu');
  await page.keyboard.press('Escape');
  await page.getByRole('menu').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  if (await page.getByTestId('phone-menu-sheet').count()) await closeMenu(page);
  assert.equal(await page.getByTestId('phone-menu-sheet').count(), 0, 'the menu sheet is still open');

  await openMenu(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('phone-menu-sheet').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'phone-menu', null, { timeout: LIMITS.waitMs });

  await toDesign(page);
  assert.ok(await testId(page, 'design-undo').isVisible() && (await testId(page, 'design-redo').isVisible()), 'undo or redo is missing in Design');
  assert.equal(await page.getByTestId('quick-add-open').count(), 0, 'Quick add shows in Design');
  await assertBar(page, DESIGN_ORDER, 'design', MOBILE_SIZE.width);
  await page.mouse.move(2, 2);
  await shot('design-bar');
  await setTheme(page, true);
  await shot('design-bar-dark');
  await setTheme(page, false);
  await testId(page, 'read-toggle').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
}

async function narrowGerman(page, baseUrl) {
  const shot = shooter(page);
  await openBook(page, baseUrl);
  await openOwnChapter(page, baseUrl);
  await page.getByTestId('phone-header').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.match(await page.getByTestId('page-counter').getAttribute('aria-label'), /^Seite \d+ von \d+/, 'the 320 px run is not in German');
  await assertBar(page, READ_ORDER, 'de-320 read', NARROW_SIZE.width);
  await shot('de-320-read');
  const sheet = await openMenu(page);
  assert.ok((await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)) <= SLACK, 'the 320 px menu scrolls sideways');
  await shot('de-320-menu');
  await closeMenu(page);
  await toDesign(page);
  await assertBar(page, DESIGN_ORDER, 'de-320 design', NARROW_SIZE.width);
  await shot('de-320-design');
  await testId(page, 'read-toggle').click();
}

export default async function ({ page, baseUrl, viewport }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await openBook(page, baseUrl);
    assert.equal(await page.getByTestId('phone-header').count(), 0, 'the phone bar shows on the desk');
    return;
  }
  const { context, touch } = await touchPage(page, { viewport: MOBILE_SIZE, locale: 'en-US' });
  try {
    await english(touch, baseUrl);
  } catch (error) {
    await mkdir(SHOT_DIR, { recursive: true });
    await writeFile(path.join(SHOT_DIR, 'err-en.txt'), String(error.stack));
    throw error;
  } finally {
    await context.close();
  }
  const narrow = await touchPage(page, { viewport: NARROW_SIZE, locale: 'de-DE' });
  await narrow.context.route('**/api/auth/me', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), locale: 'de' } });
  });
  try {
    await narrowGerman(narrow.touch, baseUrl);
  } catch (error) {
    await mkdir(SHOT_DIR, { recursive: true });
    await writeFile(path.join(SHOT_DIR, 'err-de.txt'), String(error.stack));
    await narrow.touch.screenshot({ path: path.join(SHOT_DIR, 'err-de.png') });
    throw error;
  } finally {
    await narrow.context.close();
  }
}
