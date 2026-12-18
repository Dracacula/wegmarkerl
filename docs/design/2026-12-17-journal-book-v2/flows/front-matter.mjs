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
  page.locator('[data-testid="book-page"]').evaluateAll((nodes) =>
    nodes.filter((n) => !n.closest('[data-testid="book-board"],[data-testid="book-turn"]')).map((n) => n.dataset.pageKind),
  );

async function midCoverTurn(page, shot, label) {
  await page.keyboard.press('ArrowRight');
  await page.getByTestId('book-board').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(COVER_MID_MS);
  assert.equal(await page.getByTestId('book-leaf-left').count(), 0, `${label}: a left leaf renders while the cover board swings`);
  assert.equal(await page.getByTestId('book-case').getAttribute('data-half'), 'right', `${label}: the left case half is drawn while the board swings`);
  await shot(`mid-cover-turn-${label}`);
  await page.waitForTimeout(COVER_INNER_MS);
  assert.equal(await page.getByTestId('book-leaf-left').count(), 0, `${label}: a left leaf renders while the cover board lands`);
  assert.equal(await page.getByTestId('book-board').getByTestId('book-bookplate').count(), 1, `${label}: the board's inner face is not the endpaper`);
  await shot(`mid-cover-turn-inner-${label}`);
  await waitForTurnEnd(page);
  assert.equal(await page.getByTestId('book-leaf-left').count(), 1, `${label}: the left leaf is missing after the board landed`);
  await page.keyboard.press('ArrowLeft');
  await page.getByTestId('book-board').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(COVER_MID_MS);
  assert.equal(await page.getByTestId('book-leaf-left').count(), 0, `${label}: a left leaf renders while the cover board closes`);
  await waitForTurnEnd(page);
}

async function openerFacingFirstPage(page) {
  const tabs = page.getByTestId('chapter-tab');
  for (let i = 0; i < (await tabs.count()); i += 1) {
    await tabs.nth(i).click();
    await waitForTurnEnd(page);
    const boxes = await pageBoxes(page);
    const [left, right] = await page.locator('[data-testid="book-page"]').evaluateAll((nodes) =>
      nodes.map((n) => ({ kind: n.dataset.pageKind, key: n.dataset.pageKey })),
    );
    if (left?.kind === 'opener' && right && boxes.length === 2) return right.kind;
  }
  return null;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  await openBook(page, baseUrl);

  if (viewport.width < DESKTOP_MIN_WIDTH) {
    await page.getByRole('button', { name: /contents|inhalt/i }).first().click();
    await waitForTurnEnd(page);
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
