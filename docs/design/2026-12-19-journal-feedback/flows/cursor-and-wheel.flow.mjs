import assert from 'node:assert/strict';
import { LIMITS, openBook, testId, turn } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const WHEEL_DELTA = 400;
const SETTLE_MS = 250;
const POINTER_TEST_IDS = ['design-toggle', 'share-open', 'chapter-tab'];
const TRAY_TAB_IDS = ['tray-tab-layouts', 'tray-tab-decor'];

const cursorOf = (locator) => locator.evaluate((el) => getComputedStyle(el).cursor);

async function expectCursor(locator, expected, what) {
  assert.equal(await cursorOf(locator), expected, `${what}: cursor`);
}

async function toDayPage(page) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    if (await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)[data-page-id]').count()) return;
    if (!(await turn(page, 'next'))) break;
  }
  assert.fail('no day page reached');
}

async function journalControls(page) {
  for (const id of POINTER_TEST_IDS) {
    const target = testId(page, id);
    if (await target.count()) await expectCursor(target, 'pointer', id);
  }
}

async function designTray(page) {
  await testId(page, 'design-toggle').click();
  await testId(page, 'tray-tab-decor').waitFor({ timeout: LIMITS.waitMs });
  const undo = testId(page, 'design-undo');
  assert.ok(await undo.isDisabled(), 'undo should start disabled');
  await expectCursor(undo, 'default', 'disabled undo');
  for (const id of TRAY_TAB_IDS) await expectCursor(testId(page, id), 'pointer', id);
  await expectCursor(page.locator('[data-testid="tray-tab-layouts"]').first(), 'pointer', 'layouts tab');
  await testId(page, 'tray-tab-layouts').click();
  await page.locator('[data-testid^="layout-"]').first().waitFor({ timeout: LIMITS.waitMs });
  await expectCursor(page.locator('[data-testid^="layout-"]').first(), 'pointer', 'layout card');

  await testId(page, 'tray-tab-decor').click();
  const item = page.locator('[data-tray-item]').first();
  await item.waitFor({ timeout: LIMITS.waitMs });
  await expectCursor(item, 'grab', 'tray item');

  const panel = testId(page, 'tray-panel');
  const box = await panel.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const extent = () => panel.evaluate((el) => ({ left: el.scrollLeft, sideways: el.scrollWidth - el.clientWidth, down: el.scrollHeight - el.clientHeight }));
  const before = await extent();
  await page.mouse.wheel(0, WHEEL_DELTA);
  await page.waitForTimeout(SETTLE_MS);
  const after = await extent();
  // One row in a toolbox of fixed height: what does not fit scrolls in sideways, also with a plain mouse wheel.
  assert.ok(before.down <= 1, `the Decor panel is more than one row (${before.down}px run past its bottom)`);
  if (before.sideways > 1) assert.ok(after.left > before.left, `wheel did not scroll the Decor panel (scrollLeft ${before.left} -> ${after.left})`);
  await page.mouse.wheel(0, WHEEL_DELTA * 10);
  await page.mouse.wheel(0, WHEEL_DELTA * 10);

  await testId(page, 'read-toggle').click();
}

async function otherScreens(page, baseUrl) {
  await page.goto(`${baseUrl}/`);
  const settings = page.getByRole('button', { name: 'Settings' }).first();
  await settings.waitFor({ timeout: LIMITS.waitMs });
  await expectCursor(settings, 'pointer', 'settings button');
  const link = page.locator('a[href]').first();
  if (await link.count()) await expectCursor(link, 'pointer', 'first link on the trip list');
  await settings.click();
  const item = page.getByRole('menuitem').first();
  await item.waitFor({ timeout: LIMITS.waitMs });
  await expectCursor(item, 'pointer', 'settings menu item');
  await page.keyboard.press('Escape');
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width < PHONE_MAX_WIDTH) return;
  await openBook(page, baseUrl);
  await toDayPage(page);
  await journalControls(page);
  await designTray(page);
  await shot('journal');
  await otherScreens(page, baseUrl);
  await shot('settings-menu');
}
