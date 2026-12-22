import assert from 'node:assert/strict';
import { LIMITS, openBook, pageBoxes, waitForTurnEnd } from './book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const COVER_MID_MS = 330;
const COVER_INNER_MS = 230;

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

const kinds = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes) =>
    nodes.filter((n) => !n.closest('[data-testid="book-board"],[data-testid="book-turn"]')).map((n) => n.dataset.pageKind),
  );

/** Samples every frame of a cover turn in the page, so the checks do not depend on how long a screenshot takes. */
const recordBoard = (page) =>
  page.evaluate(() => {
    const log = { frames: 0, leftLeafWithBoard: 0, wrongHalf: 0, plateOnBoard: 0, done: false };
    window.__boardLog = log;
    const tick = () => {
      const board = document.querySelector('[data-testid="book-board"]');
      if (board) {
        log.frames += 1;
        if (document.querySelector('[data-testid="book-leaf-left"]')) log.leftLeafWithBoard += 1;
        if (document.querySelector('[data-testid="book-case"]')?.getAttribute('data-half') !== 'right') log.wrongHalf += 1;
        if (board.querySelector('[data-testid="book-bookplate"]')) log.plateOnBoard += 1;
      }
      if (board || log.frames === 0) requestAnimationFrame(tick);
      else log.done = true;
    };
    requestAnimationFrame(tick);
  });

const boardLog = (page) => page.evaluate(() => window.__boardLog);

async function midCoverTurn(page, shot, label) {
  await recordBoard(page);
  await page.keyboard.press('ArrowRight');
  await page.getByTestId('book-board').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(COVER_MID_MS);
  await shot(`mid-cover-turn-${label}`);
  await page.waitForTimeout(COVER_INNER_MS);
  await shot(`mid-cover-turn-inner-${label}`);
  await waitForTurnEnd(page);
  const opened = await boardLog(page);
  assert.ok(opened.frames > 0, `${label}: the cover board was never seen`);
  assert.equal(opened.leftLeafWithBoard, 0, `${label}: a left leaf renders while the cover board swings or lands (${opened.leftLeafWithBoard} of ${opened.frames} frames)`);
  assert.equal(opened.wrongHalf, 0, `${label}: the left case half is drawn while the board swings (${opened.wrongHalf} of ${opened.frames} frames)`);
  assert.ok(opened.plateOnBoard > 0, `${label}: the board's inner face is not the endpaper`);
  assert.equal(await page.getByTestId('book-leaf-left').count(), 1, `${label}: the left leaf is missing after the board landed`);

  await recordBoard(page);
  await page.keyboard.press('ArrowLeft');
  await page.getByTestId('book-board').waitFor({ timeout: LIMITS.waitMs });
  await waitForTurnEnd(page);
  const closed = await boardLog(page);
  assert.ok(closed.frames > 0, `${label}: the cover board was never seen closing`);
  assert.equal(closed.leftLeafWithBoard, 0, `${label}: a left leaf renders while the cover board closes (${closed.leftLeafWithBoard} of ${closed.frames} frames)`);
}

async function openerFacingFirstPage(page) {
  const tabs = page.getByTestId('chapter-tab');
  for (let i = 0; i < (await tabs.count()); i += 1) {
    await tabs.nth(i).click();
    await waitForTurnEnd(page);
    const boxes = await pageBoxes(page);
    const [left, right] = await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes) =>
      nodes.map((n) => ({ kind: n.dataset.pageKind, key: n.dataset.pageKey })),
    );
    if (left?.kind === 'opener' && right && boxes.length === 2) return right.kind;
  }
  return null;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  await openBook(page, baseUrl);

  if (viewport.width < DESKTOP_MIN_WIDTH) {
    for (let turn = 0; turn < 3 && !(await page.getByTestId('book-contents').isVisible()); turn++) {
      await page.keyboard.press('ArrowRight');
      await waitForTurnEnd(page);
    }
    await shot('contents-phone');
    const overflow = await page.getByTestId('book-contents').evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(overflow <= 0, `phone contents overflow by ${overflow}px`);
    return;
  }

  await shot('cover-closed');
  await setTheme(page, true);
  await shot('cover-closed-dark');
  await setTheme(page, false);

  await midCoverTurn(page, shot, 'light');
  await setTheme(page, true);
  await midCoverTurn(page, shot, 'dark');
  await setTheme(page, false);

  await page.keyboard.press('ArrowRight');
  await waitForTurnEnd(page);
  assert.deepEqual((await kinds(page)).slice(0, 2), ['inside-cover', 'contents'], 'inside cover | contents expected');
  await shot('inside-cover-contents');
  await setTheme(page, true);
  await shot('inside-cover-contents-dark');
  await setTheme(page, false);

  await page.keyboard.press('ArrowRight');
  await waitForTurnEnd(page);
  if ((await kinds(page)).includes('contents')) await shot('contents-continuation');

  const facing = await openerFacingFirstPage(page);
  assert.ok(facing, 'no chapter with an opener page on the left facing its next page');
  await shot(`opener-facing-${facing}`);
  await setTheme(page, true);
  await shot(`opener-facing-${facing}-dark`);
  await setTheme(page, false);
}
