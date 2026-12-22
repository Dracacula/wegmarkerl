import assert from 'node:assert/strict';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, pageBoxes, settled, turn, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 250;
const STEP_MS = 16;
const TYPED = ' (edited by flow)';
const UNDO = 'Control+z';
const REDO = 'Control+Shift+z';

const pause = (ms = STEP_MS) => new Promise((resolve) => setTimeout(resolve, ms));
const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

async function findNote(page) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const id = await page.evaluate(() => {
      for (const paper of document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *)')) {
        if (!paper.dataset.pageId) continue;
        for (const el of paper.querySelectorAll('[data-element-type="note"]')) {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (hit?.closest('[data-element-id]')?.dataset.elementId === el.dataset.elementId) return el.dataset.elementId;
        }
      }
      return null;
    });
    if (id) return id;
    if (!(await turn(page, 'next'))) break;
  }
  return null;
}

const present = (page, id) => page.locator(`[data-element-id="${id}"]:not([data-testid="book-parked"] *)`).count();
const noteText = (page, id) => page.locator(`[data-element-id="${id}"]:not([data-testid="book-parked"] *)`).first().innerText();

async function expectCount(page, id, expected, what) {
  const deadline = Date.now() + LIMITS.waitMs;
  while ((await present(page, id)) !== expected && Date.now() < deadline) await page.waitForTimeout(STEP_MS * 5);
  assert.equal(await present(page, id), expected, what);
}

async function designShortcuts(page, id) {
  await page.getByTestId('design-toggle').click();
  const note = page.locator(`[data-element-id="${id}"]:not([data-testid="book-parked"] *)`).first();
  const box = await note.boundingBox();
  await page.mouse.click(centre(box).x, centre(box).y);
  await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
  await page.keyboard.press('Delete');
  await expectCount(page, id, 0, 'Delete did not remove the element');
  await page.keyboard.press(UNDO);
  await expectCount(page, id, 1, 'Ctrl+Z did not bring the element back');
  await page.keyboard.press(REDO);
  await expectCount(page, id, 0, 'Ctrl+Shift+Z did not delete it again');
  await page.keyboard.press(UNDO);
  await expectCount(page, id, 1, 'Ctrl+Z did not bring the element back a second time');
  await page.keyboard.press('Escape');
  await page.getByTestId('read-toggle').click();
  await page.waitForTimeout(SETTLE_MS);
}

async function readModeEdit(page, id, saves) {
  const note = page.locator(`[data-element-id="${id}"]:not([data-testid="book-parked"] *)`).first();
  const original = await noteText(page, id);
  const box = await note.boundingBox();
  await page.mouse.dblclick(centre(box).x, centre(box).y);
  const area = note.locator('textarea').first();
  await area.waitFor({ timeout: LIMITS.waitMs });
  await page.keyboard.press('End');
  await page.keyboard.type(TYPED);
  assert.ok((await area.inputValue()).endsWith(TYPED), 'typing did not reach the note');

  await page.keyboard.press(UNDO);
  assert.equal(await present(page, id), 1, 'Ctrl+Z inside the textarea removed the element');
  await area.waitFor({ timeout: LIMITS.waitMs });
  if (!(await area.inputValue()).endsWith(TYPED)) await page.keyboard.type(TYPED);

  await area.evaluate((el) => el.blur());
  await note.locator('textarea').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await settled(page, saves);
  assert.ok((await noteText(page, id)).includes(TYPED.trim()), 'the typed text was not kept after blur');

  await page.keyboard.press(UNDO);
  const deadline = Date.now() + LIMITS.waitMs;
  while ((await noteText(page, id)) !== original && Date.now() < deadline) await pause(STEP_MS * 5);
  assert.equal(await noteText(page, id), original, 'Ctrl+Z outside the textarea did not revert the note');
  await settled(page, saves);
}

async function touchEdit(page, id) {
  const note = page.locator(`[data-element-id="${id}"]:not([data-testid="book-parked"] *)`).first();
  const box = await note.boundingBox();
  const { x, y } = centre(box);
  await page.touchscreen.tap(x, y);
  await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: px, clientY: py })), [x, y]);
  await note.locator('textarea').first().waitFor({ timeout: LIMITS.waitMs });
  await page.keyboard.press('Escape');
  await note.locator('textarea').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
}

async function run(page, saves, phone) {
  await pageBoxes(page);
  const id = await findNote(page);
  assert.ok(id, 'no editable page with a note');
  if (phone) return touchEdit(page, id);
  await designShortcuts(page, id);
  await readModeEdit(page, id, saves);
}

async function withRestore(page, phone) {
  const saves = watchSaves(page);
  const before = await bookState(page);
  let failure = null;
  try {
    await run(page, saves, phone);
  } catch (error) {
    failure = error;
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await settled(page, saves);
  }
  if (failure) {
    for (let i = 0; i < 6; i += 1) await page.keyboard.press(UNDO).catch(() => {});
    await settled(page, saves);
  }
  await assertBookRestored(page, before);
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await openBook(page, baseUrl);
    await withRestore(page, false);
    return;
  }
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  try {
    await openBook(phone, baseUrl);
    await withRestore(phone, true);
  } finally {
    await context.close();
  }
}
