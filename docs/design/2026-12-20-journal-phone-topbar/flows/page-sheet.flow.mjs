import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, settled, testId, undoAll, waitForTurnEnd, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';
import { closeSheet, counterText, jumpToRail, openOwnChapter, openSheet, railCount, railItems, sheetOf } from './pageSheet.mjs';
import { PHONE_MAX_WIDTH } from '../../ui-check/helpers.mjs';

const SHOT_DIR = process.env.PAGE_SHEET_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-page-sheet');
const SETTLE_MS = 300;
const NARROW_SIZE = Object.freeze({ width: 320, height: 640 });
const OVERFLOW_SLACK = 0.5;
const MIN_RAIL_PAGES = 4;

const pageKeys = (page) =>
  page
    .locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)')
    .evaluateAll((nodes) => nodes.filter((n) => !n.closest('[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]')).map((n) => n.dataset.pageKey).join('|'));

const shooter = (page) => async (name) => {
  await mkdir(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
};

const headerOverflow = (page) => page.getByTestId('phone-header').evaluate((bar) => Math.max(...[...bar.children].map((c) => c.getBoundingClientRect().right - bar.getBoundingClientRect().right), bar.getBoundingClientRect().left - Math.min(...[...bar.children].map((c) => c.getBoundingClientRect().left))));

async function touchPage(page, options) {
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, hasTouch: true, isMobile: true, ...options });
  return { context, touch: await context.newPage() };
}

async function readAndDesign(page, baseUrl) {
  const shot = shooter(page);
  await openBook(page, baseUrl);
  await openOwnChapter(page, baseUrl);
  const saves = watchSaves(page);
  const start = await bookState(page);
  let failure = null;
  try {
    assert.ok(await page.getByTestId('page-counter').isVisible(), 'the phone header has no page counter');
    assert.match(await counterText(page), /^\d+\/\d+$/, `the counter reads "${await counterText(page)}", not "n / total"`);
    assert.equal(await page.getByTestId('page-strip').count(), 0, 'the page strip is still drawn');
    assert.equal(await page.getByTestId('phone-bar').count(), 0, 'the bottom bar is still drawn');
    assert.equal(await headerOverflow(page) <= OVERFLOW_SLACK, true, 'the read header overflows');
    await page.waitForTimeout(SETTLE_MS);
    await shot('read-closed');

    const pagesInRail = await railCount(page);
    assert.ok(pagesInRail >= MIN_RAIL_PAGES, `demo precondition: the chapter has only ${pagesInRail} pages`);
    const keysBefore = await pageKeys(page);
    const counterBefore = await counterText(page);
    await jumpToRail(page, pagesInRail - 2);
    assert.notEqual(await pageKeys(page), keysBefore, 'jumping from the rail did not change the page');
    assert.notEqual(await counterText(page), counterBefore, 'the counter did not follow the jump');

    const sheet = await openSheet(page);
    assert.equal(await sheet.getByTestId('add-page-sheet').count(), 0, 'the read sheet offers adding a page');
    assert.equal(await sheet.getByTestId('page-delete').count(), 0, 'the read sheet offers deleting a page');
    await shot('read-sheet');

    await sheet.getByTestId('page-sheet-chapters').click();
    const rows = sheet.getByTestId('phone-chapter');
    assert.ok((await rows.count()) >= 2, 'demo precondition: fewer than two chapters');
    await shot('chapters');
    const other = rows.filter({ hasNot: page.locator('[aria-current="true"]') }).first();
    const chaptersBefore = await pageKeys(page);
    await other.click();
    await sheetOf(page).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    assert.notEqual(await pageKeys(page), chaptersBefore, 'picking another chapter did not change the pages');

    await openSheet(page);
    await sheetOf(page).getByTestId('page-sheet-contents').click();
    await sheetOf(page).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    await shot('contents');

    await openSheet(page);
    await sheetOf(page).getByTestId('page-sheet-chapters').click();
    await shot('contents-chapters');
    await sheetOf(page).getByTestId('phone-chapter').nth(1).click();
    await sheetOf(page).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);

    await testId(page, 'design-toggle').click();
    await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
    await page.waitForTimeout(SETTLE_MS);
    await shot('design-closed');
    assert.ok((await headerOverflow(page)) <= OVERFLOW_SLACK, `the design header overflows by ${await headerOverflow(page)} px`);
    await jumpToRail(page, 2);
    const designSheet = await openSheet(page);
    await shot('design-sheet');

    const total = await railItems(page).count();
    await designSheet.getByTestId('add-page-sheet').click();
    await page.getByTestId('add-page-blank').click();
    await settled(page, saves);
    assert.equal(await railCount(page), total + 1, 'adding a page from the sheet did not add one to the rail');
    await testId(page, 'design-undo').click();
    await settled(page, saves);
    assert.equal(await railCount(page), total, 'undo did not remove the added page');

    await jumpToRail(page, 2);
    const moveSheet = await openSheet(page);
    const orderBefore = await railItems(page).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')).join('|'));
    const currentBefore = await moveSheet.locator('[data-testid="page-rail-item"][aria-current="page"]').getAttribute('aria-label');
    await moveSheet.getByTestId('page-move-later').click();
    await settled(page, saves);
    const orderMoved = await railItems(page).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')).join('|'));
    assert.notEqual(orderMoved, orderBefore, 'Later did not change the page order');
    assert.equal(await sheetOf(page).locator('[data-testid="page-rail-item"][aria-current="page"]').getAttribute('aria-label'), currentBefore, 'the moved page is no longer the current one');
    await closeSheet(page);
    await testId(page, 'design-undo').click();
    await settled(page, saves);
    await openSheet(page);
    assert.equal(await railItems(page).evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')).join('|')), orderBefore, 'undo did not restore the page order');
    await closeSheet(page);
  } catch (error) {
    failure = error;
    await import('node:fs/promises').then((fs) => fs.writeFile(path.join(SHOT_DIR, 'err.txt'), String(error.stack)));
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if ((await page.getByTestId('design-undo').count()) === 0) await testId(page, 'design-toggle').click().catch(() => {});
    await undoAll(page).catch(() => {});
    await settled(page, saves).catch(() => {});
  }
  await assertBookRestored(page, start);
  if (failure) throw failure;
}

async function narrowGerman(page, baseUrl) {
  const shot = shooter(page);
  await openBook(page, baseUrl);
  await openOwnChapter(page, baseUrl);
  await page.getByTestId('phone-header').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.match(await page.getByTestId('page-counter').getAttribute('aria-label'), /^Seite \d+ von \d+/, 'the 320 px run is not in German');
  await shot('de-320-read');
  const sheet = await openSheet(page);
  await shot('de-320-sheet');
  const box = await sheet.boundingBox();
  assert.ok(box.x >= -OVERFLOW_SLACK && box.x + box.width <= NARROW_SIZE.width + OVERFLOW_SLACK, 'the 320 px sheet is wider than the screen');
  assert.ok((await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)) <= OVERFLOW_SLACK, 'the 320 px sheet scrolls sideways');
  await closeSheet(page);
  await testId(page, 'design-toggle').click();
  await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  await shot('de-320-design');
  await openSheet(page);
  await shot('de-320-design-sheet');
  await closeSheet(page);
  await testId(page, 'read-toggle').click();
}

export default async function ({ page, baseUrl, viewport }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await openBook(page, baseUrl);
    assert.equal(await page.getByTestId('page-counter').count(), 0, 'the desktop book shows the phone page counter');
    return;
  }
  const { context, touch } = await touchPage(page, { viewport: MOBILE_SIZE, locale: 'en-US' });
  try {
    await readAndDesign(touch, baseUrl);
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
  } finally {
    await narrow.context.close();
  }
}
