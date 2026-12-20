import assert from 'node:assert/strict';
import { closeSheet, jumpToRail, openOwnChapter, openSheet } from '../../2026-12-20-journal-phone-topbar/flows/pageSheet.mjs';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, pageBoxes, settled, testId, turn, undoAll, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const RING_PX = 28;
const RING_TOLERANCE_PX = 1;
const MIN_HIT_PX = 44;
const SETTLE_MS = 300;
const ADD_BUTTONS = '[data-testid^="add-page-"]:is([data-testid="add-page-spine"],[data-testid="add-page-fore-edge"])';

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

async function toDesign(page) {
  await testId(page, 'design-toggle').click();
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    if (await page.locator(ADD_BUTTONS).count()) return;
    if (!(await turn(page, 'next'))) break;
  }
  assert.fail('no add-page button reached in design mode');
}

const ringState = (locator) =>
  locator.evaluate((el) => {
    const css = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const hit = getComputedStyle(el, '::before');
    return { width: r.width, height: r.height, style: css.borderTopStyle, color: css.borderTopColor, hitW: parseFloat(hit.width), hitH: parseFloat(hit.height), shadow: css.boxShadow, bg: css.backgroundColor };
  });

const pageCount = (page) =>
  page.evaluate(async () => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    return trips.reduce((sum, trip) => sum + (trip.activeChapter ? JSON.parse(trip.activeChapter.documentJson).pages.length : 0), 0);
  });

async function addBlank(page, button, saves) {
  await settled(page, saves);
  const before = await pageCount(page);
  await button.click();
  await testId(page, 'add-page-blank').click();
  await settled(page, saves);
  assert.equal(await pageCount(page), before + 1, 'clicking the add-page button did not add a page');
}

async function desktop(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  await pageBoxes(page);
  const saves = watchSaves(page);
  const start = await bookState(page);
  let failure = null;
  try {
    await toDesign(page);
    await page.waitForTimeout(SETTLE_MS);
    const button = page.locator(ADD_BUTTONS).first();
    await page.mouse.move(2, 2);
    const rest = await ringState(button);
    assert.ok(Math.abs(rest.width - RING_PX) <= RING_TOLERANCE_PX && Math.abs(rest.height - RING_PX) <= RING_TOLERANCE_PX, `ring is ${rest.width}x${rest.height}, expected ${RING_PX}`);
    assert.equal(rest.style, 'dashed', 'ring is not dashed at rest');
    assert.equal(rest.shadow, 'none', `ring still has a shadow: ${rest.shadow}`);
    await shot('rest');

    await button.hover();
    await page.waitForTimeout(SETTLE_MS);
    const hover = await ringState(button);
    assert.equal(hover.style, 'solid', 'ring is not solid on hover');
    assert.notEqual(hover.color, rest.color, 'hover did not change the line colour');
    await shot('hover');

    await page.mouse.move(2, 2);
    await page.keyboard.press('Escape');
    await button.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    assert.ok(await button.evaluate((el) => el === document.activeElement), 'Tab did not reach the add-page button');
    const outline = await button.evaluate((el) => ({ w: getComputedStyle(el).outlineWidth, o: getComputedStyle(el).outlineOffset }));
    assert.equal(outline.w, '2px', 'focus ring is not 2px');
    assert.equal(outline.o, '2px', 'focus ring is not offset 2px');
    await shot('focus');

    await setTheme(page, true);
    await page.waitForTimeout(SETTLE_MS);
    await shot('dark-rest');
    await setTheme(page, false);

    await addBlank(page, button, saves);
  } catch (error) {
    failure = error;
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await undoAll(page);
    await settled(page, saves);
  }
  await assertBookRestored(page, start);
  if (failure) throw failure;
}

async function phone(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  await pageBoxes(page);
  await testId(page, 'design-toggle').click();
  await page.waitForTimeout(SETTLE_MS);
  await shot('mobile');
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const touch = await context.newPage();
  try {
    await openBook(touch, baseUrl);
    await openOwnChapter(touch, baseUrl);
    await pageBoxes(touch);
    const saves = watchSaves(touch);
    const start = await bookState(touch);
    let failure = null;
    try {
      await testId(touch, 'design-toggle').click();
      await touch.waitForTimeout(SETTLE_MS);
      await jumpToRail(touch, 2);
      const sheet = await openSheet(touch);
      const button = sheet.getByTestId('add-page-sheet');
      const box = await button.boundingBox();
      assert.ok(box.width >= MIN_HIT_PX && box.height >= MIN_HIT_PX, `the sheet's add box is ${box.width}x${box.height}, below ${MIN_HIT_PX}`);
      assert.equal((await ringState(button.locator('span').first())).style, 'dashed', 'the sheet add box is not dashed');
      await shot('mobile-sheet');
      await settled(touch, saves);
      const before = await pageCount(touch);
      await button.tap();
      await testId(touch, 'add-page-blank').tap();
      await settled(touch, saves);
      assert.equal(await pageCount(touch), before + 1, 'tapping the add-page button did not add a page');
      await closeSheet(touch);
    } catch (error) {
      failure = error;
    } finally {
      await touch.keyboard.press('Escape').catch(() => {});
      await undoAll(touch);
      await settled(touch, saves);
    }
    await assertBookRestored(touch, start);
    if (failure) throw failure;
  } finally {
    await context.close();
  }
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) await desktop(page, baseUrl, shot);
  else await phone(page, baseUrl, shot);
}
