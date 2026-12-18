import assert from 'node:assert/strict';
import { LIMITS, openBook, waitForTurnEnd } from './book.mjs';

const BOOK_ENDPOINT = '/api/atlas/journal/book';
const DESKTOP_MIN_WIDTH = 1024;
const BESIDE_MIN_WIDTH = 1180;
const SAVE_WAIT_MS = 8000;
const POLL_MS = 150;
const TITLE_MAX = 80;
const NEW_HEADING = 'Unsere Tage, geordnet';
const LONG_TITLE = 'Mein langes Reisetagebuch über Dolomiten Südtirol Trentino und die vielen Herbstwanderungen im Jahr';

const readBook = (page) =>
  page.evaluate(async (url) => {
    const response = await fetch(url, { credentials: 'include' });
    return JSON.parse((await response.json()).documentJson);
  }, BOOK_ENDPOINT);

async function until(page, what, check) {
  const deadline = Date.now() + SAVE_WAIT_MS;
  let last;
  while (Date.now() < deadline) {
    last = await readBook(page);
    if (check(last)) return last;
    await page.waitForTimeout(POLL_MS);
  }
  assert.fail(`${what} was not saved within ${SAVE_WAIT_MS} ms: ${JSON.stringify(last)}`);
}

async function enterDesign(page) {
  await page.getByTestId('design-toggle').click();
  await page.getByTestId('design-done').waitFor({ timeout: LIMITS.waitMs });
}

async function leaveDesign(page) {
  await page.getByTestId('design-done').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
}

async function typeInto(page, testId, text) {
  const field = page.getByTestId(testId).first();
  await field.click();
  await page.keyboard.press('Control+A');
  if (text === '') await page.keyboard.press('Backspace');
  else await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

/** The cover first; from there the contents page is two turns away on a phone (inside cover, then contents) and one spread away on a desktop. */
async function openContents(page, desktop) {
  await page.keyboard.press('ArrowRight');
  await waitForTurnEnd(page);
  if (!desktop) {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
  }
  await page.getByTestId('book-contents').waitFor({ timeout: LIMITS.waitMs });
}

async function reloadToCover(page) {
  await page.reload();
  await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('book-cover-face').waitFor({ timeout: LIMITS.waitMs });
}

export default async function ({ page, baseUrl, viewport, shot }) {
  const desktop = viewport.width >= DESKTOP_MIN_WIDTH;
  await openBook(page, baseUrl);

  const before = await readBook(page);
  assert.equal(before.bookplate.nameOverride, undefined, 'demo precondition: the bookplate already has its own wording');
  assert.deepEqual(before.contents.decor, [], 'demo precondition: the contents page already has decor');
  assert.ok(before.cover.front === 'photo' && !before.cover.photoAttachmentId, 'demo precondition: the cover must be a photo front without a photo');
  const originalLinen = before.cover.linen;
  const linen = originalLinen === 'navy' ? 'oxblood' : 'navy';
  const originalTitle = before.cover.title;

  // The cover: materials beside the book (in the footer on a phone), typing on the cover.
  await enterDesign(page);
  const samples = page.getByTestId('material-samples');
  await samples.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await samples.getAttribute('data-placement'), desktop && viewport.width >= BESIDE_MIN_WIDTH ? 'beside' : 'footer', 'material samples are in the wrong place for this width');
  assert.equal(await page.getByTestId('book-cover-label').count(), 0, 'designing shows the label plate instead of the empty photo window');
  const emptyWindow = page.getByTestId('book-cover-window');
  await emptyWindow.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await emptyWindow.getAttribute('data-empty'), 'true', 'the photo window is not marked empty');
  await shot('cover-window-empty');
  await emptyWindow.getByRole('button').click();
  const picker = page.getByRole('dialog');
  await picker.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await page.getByTestId('photo-upload').count(), 0, 'the cover picker offers an upload');
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await page.getByTestId('book-cover-title').click();
  await shot('cover-design');

  await page.getByTestId(`cover-linen-${linen}`).click();
  assert.equal(await page.getByTestId('book-cover-face').getAttribute('data-linen'), linen, 'the cover did not change linen');
  await until(page, 'the linen', (book) => book.cover.linen === linen);

  await typeInto(page, 'book-cover-title', LONG_TITLE);
  const title = page.getByTestId('book-cover-title');
  assert.equal((await title.textContent()).length, TITLE_MAX, 'the cover title does not stop at 80 characters');
  const fit = await title.evaluate((node) => ({ overflowX: node.scrollWidth - node.clientWidth, outside: node.getBoundingClientRect().right - node.closest('[data-testid="book-cover-face"]').getBoundingClientRect().right }));
  assert.ok(fit.overflowX <= 1, `the cover title overflows its box by ${fit.overflowX}px`);
  assert.ok(fit.outside <= 0, `the cover title reaches ${fit.outside}px past the cover`);
  await until(page, 'the title', (book) => book.cover.title?.length === TITLE_MAX);
  await shot('cover-title-long');

  // The contents page: heading typed on the page, decor from the tray, both saved with the book.
  await leaveDesign(page);
  await openContents(page, desktop);
  assert.equal(await page.getByTestId('contents-flag').count(), 0, 'the contents flag shows while reading');
  await enterDesign(page);
  const flag = page.getByTestId('contents-flag');
  if (desktop) {
    await flag.waitFor({ timeout: LIMITS.waitMs });
    const text = (await flag.textContent()) ?? '';
    assert.match(text, /Inhalt|Contents/, 'the contents flag does not name the page');
    assert.equal(await flag.getByRole('button').count(), 0, 'the contents flag carries a menu with nothing behind it');
    await shot('contents-flag');
  } else {
    assert.equal(await flag.count(), 0, 'a phone shows no page flags');
  }
  await typeInto(page, 'contents-heading', NEW_HEADING);
  await until(page, 'the heading', (book) => book.contents.heading === NEW_HEADING);

  await page.getByTestId('tray-tab-decor').click();
  await page.locator('[data-testid^="tray-item-sticker-"]').first().click();
  await page.locator('[data-testid="book-contents"] ~ [data-element-type="sticker"]').first().waitFor({ timeout: LIMITS.waitMs });
  await until(page, 'the decor sticker', (book) => book.contents.decor.length === 1 && book.contents.decor[0].type === 'sticker');
  await shot('contents-design');

  // A reload brings back all of it, and read mode draws the decor through the same element views.
  await reloadToCover(page);
  assert.equal(await page.getByTestId('book-cover-face').getAttribute('data-linen'), linen, 'the linen did not survive a reload');
  assert.equal(await page.getByTestId('book-cover-title').textContent(), LONG_TITLE.slice(0, TITLE_MAX), 'the title did not survive a reload');
  await openContents(page, desktop);
  assert.equal((await page.getByTestId('book-contents').locator('h3').textContent()).trim(), NEW_HEADING, 'the contents heading did not survive a reload');
  assert.equal(await page.locator('[data-testid="book-page"][data-page-kind="contents"] [data-element-type="sticker"]').count(), 1, 'the contents decor is not drawn in read mode');
  await shot('contents-read-decor');

  // Hide a chapter, see it struck through, then show it again.
  await enterDesign(page);
  const rows = page.getByTestId('contents-row');
  assert.ok((await rows.count()) > 0, 'the contents list is empty');
  const first = rows.first();
  await first.click();
  await first.getByTestId('contents-hide').click();
  assert.equal(await first.getAttribute('data-hidden'), 'true', 'hiding did not mark the chapter');
  assert.ok((await first.locator('b.line-through').count()) === 1, 'a hidden chapter is not struck through in design mode');
  await shot('contents-hidden');
  await first.getByTestId('contents-show-again').click();
  assert.equal(await first.getAttribute('data-hidden'), null, 'showing again left the chapter hidden');

  // The bookplate: its own wording, then back to following the cover.
  if (!desktop) {
    await page.keyboard.press('ArrowLeft');
    await waitForTurnEnd(page);
  }
  assert.equal(await page.getByTestId('book-endpaper').count(), 1, 'the inside cover is not on screen');
  await typeInto(page, 'book-bookplate-name', 'Lena & Jonas');
  await page.getByTestId('bookplate-follow-cover').waitFor({ timeout: LIMITS.waitMs });
  await until(page, 'the bookplate wording', (book) => book.bookplate.nameOverride === 'Lena & Jonas');
  await shot('bookplate-own');
  await page.getByTestId('bookplate-follow-cover').click();
  assert.equal(await page.getByTestId('bookplate-follow-cover').count(), 0, 'the plate still has its own wording');
  await until(page, 'the plate following the cover', (book) => book.bookplate.nameOverride === undefined);

  // Put the demo book back exactly as it was.
  if (!desktop) {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
  }
  const sticker = page.locator('[data-testid="book-page"][data-page-kind="contents"] [data-element-type="sticker"]').first();
  await sticker.click();
  await page.keyboard.press('Delete');
  await typeInto(page, 'contents-heading', '');
  await page.keyboard.press('ArrowLeft');
  await waitForTurnEnd(page);
  if (!desktop) {
    await page.keyboard.press('ArrowLeft');
    await waitForTurnEnd(page);
  }
  await page.getByTestId(`cover-linen-${originalLinen}`).click();
  if (originalTitle === undefined) await typeInto(page, 'book-cover-title', '');
  else await typeInto(page, 'book-cover-title', originalTitle);

  const restored = await until(page, 'the restore', (book) =>
    book.cover.linen === originalLinen && book.cover.title === originalTitle && book.contents.heading === before.contents.heading && book.contents.decor.length === 0,
  );
  assert.deepEqual(restored.cover, before.cover, 'the cover is not as it was');
  assert.deepEqual(restored.contents, before.contents, 'the contents are not as they were');
  assert.deepEqual(restored.bookplate, before.bookplate, 'the bookplate is not as it was');

  await reloadToCover(page);
  assert.equal(await page.getByTestId('book-cover-face').getAttribute('data-linen'), originalLinen, 'the restored linen did not survive a reload');
  assert.deepEqual(await readBook(page), before, 'the book is not as it was after the reload');
}
