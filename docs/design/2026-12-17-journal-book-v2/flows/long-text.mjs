import assert from 'node:assert/strict';
import { LIMITS, openBook, settled, waitForTurnEnd, watchSaves } from './book.mjs';

const BOOK_ENDPOINT = '/api/atlas/journal/book';
const ME_ENDPOINT = '/api/auth/me';
const LOCALE_STORAGE_KEY = 'wegmarkerl.locale';
const TITLE_MAX = 80;
const SAVE_WAIT_MS = 8000;
const POLL_MS = 150;
const OVERFLOW_TOLERANCE_PX = 1;
const GERMAN = 'de';
const LONG_TITLE = 'Hochgebirgswanderungsführerprüfungsvorbereitungskurs über Donaudampfschifffahrtsgesellschaftskapitänsmützen';

const api = (page, method, path, body) =>
  page.evaluate(
    async ({ method, path, body }) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      const response = await fetch(path, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}`);
      return response.status === 204 ? null : response.json();
    },
    { method, path, body },
  );

const readBook = (page) => api(page, 'GET', BOOK_ENDPOINT);

async function until(page, what, check) {
  const deadline = Date.now() + SAVE_WAIT_MS;
  let last;
  while (Date.now() < deadline) {
    last = JSON.parse((await readBook(page)).documentJson);
    if (check(last)) return last;
    await page.waitForTimeout(POLL_MS);
  }
  assert.fail(`${what} was not saved within ${SAVE_WAIT_MS} ms: ${JSON.stringify(last)}`);
}

async function enterDesign(page) {
  await page.getByTestId('design-toggle').click();
  await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
}

async function leaveDesign(page) {
  await page.getByTestId('read-toggle').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
}

async function typeInto(page, testId, text) {
  const field = page.getByTestId(testId).first();
  await field.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

const pageHasHorizontalOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function assertNoPageOverflow(page, label) {
  const overflow = await pageHasHorizontalOverflow(page);
  assert.ok(overflow <= OVERFLOW_TOLERANCE_PX, `${label}: the page scrolls sideways by ${overflow}px`);
}

/** The cover first; the contents page is one spread away on a desktop and two turns on a phone. */
async function openContents(page, desktop) {
  await page.keyboard.press('ArrowRight');
  await waitForTurnEnd(page);
  if (!desktop) {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
  }
  await page.getByTestId('book-contents').waitFor({ timeout: LIMITS.waitMs });
}

async function turnToDayPage(page) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const found = await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)[data-page-kind="day"][data-page-id]').count();
    if (found > 0) return;
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(LIMITS.settleMs);
  }
  assert.fail('no day page of an editable chapter was found');
}

/** Whatever this flow changed is written back from the document it found, and the book is read again to prove it. */
async function restoreBook(page, before) {
  const current = await readBook(page);
  await api(page, 'PUT', BOOK_ENDPOINT, { documentJson: before.documentJson, expectedRevision: current.revision });
  await page.reload();
  await page.getByTestId('book-cover-face').waitFor({ timeout: LIMITS.waitMs });
  const after = await readBook(page);
  assert.deepEqual(JSON.parse(after.documentJson), JSON.parse(before.documentJson), 'the book is not as it was');
}

/** The flow runs in German whatever the account speaks; the account language is put back afterwards. Returns the language to restore, or null when none was changed. */
async function switchToGerman(page) {
  const { locale } = await api(page, 'GET', ME_ENDPOINT);
  if (locale === GERMAN) return null;
  await api(page, 'PATCH', ME_ENDPOINT, { locale: GERMAN });
  return locale;
}

async function restoreLocale(page, locale) {
  await api(page, 'PATCH', ME_ENDPOINT, { locale });
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), { key: LOCALE_STORAGE_KEY, value: locale });
}

/** Long German words must wrap, truncate or hyphenate inside their box; nothing may push the page sideways. */
export default async function ({ page, baseUrl, viewport, shot }) {
  const desktop = viewport.width >= 1024;
  await openBook(page, baseUrl);
  const previousLocale = await switchToGerman(page);
  const saves = watchSaves(page);
  let before;
  let failure = null;

  try {
    if (previousLocale) await openBook(page, baseUrl);
    before = await readBook(page);
    assert.equal(await page.getByTestId('book').getAttribute('lang'), GERMAN, 'the book is not in German, so the German labels are not under test');
    assert.equal(await page.getByTestId('book').evaluate((node) => getComputedStyle(node).hyphens), 'auto', 'the book does not hyphenate');
    const originalTitle = JSON.parse(before.documentJson).cover.title;
    assert.notEqual(originalTitle, LONG_TITLE.slice(0, TITLE_MAX), 'demo precondition: the cover already has the long title');

    await enterDesign(page);
    await typeInto(page, 'book-cover-title', LONG_TITLE);
    const title = page.getByTestId('book-cover-title');
    assert.equal(await title.evaluate((node) => getComputedStyle(node).hyphens), 'manual', 'text being typed is hyphenated');
    assert.equal((await title.textContent()).length, TITLE_MAX, 'the cover title does not stop at 80 characters');
    const fit = await title.evaluate((node) => {
      const face = node.closest('[data-testid="book-cover-face"]').getBoundingClientRect();
      return { overflowX: node.scrollWidth - node.clientWidth, outside: node.getBoundingClientRect().right - face.right };
    });
    assert.ok(fit.overflowX <= OVERFLOW_TOLERANCE_PX, `the cover title overflows its box by ${fit.overflowX}px`);
    assert.ok(fit.outside <= 0, `the cover title reaches ${fit.outside}px past the cover`);
    await until(page, 'the long title', (book) => book.cover.title === LONG_TITLE.slice(0, TITLE_MAX));
    await assertNoPageOverflow(page, 'the cover with the long title');
    await shot('long-text-cover');

    await leaveDesign(page);
    await openContents(page, desktop);
    const contents = await page.getByTestId('book-contents').boundingBox();
    assert.ok(contents, 'the contents page has no box');
    for (const row of await page.getByTestId('contents-row').all()) {
      const box = await row.boundingBox();
      assert.ok(box && box.x + box.width <= contents.x + contents.width + OVERFLOW_TOLERANCE_PX, 'a contents row reaches past its page');
    }
    await assertNoPageOverflow(page, 'the contents page');
    await shot('long-text-contents');

    await turnToDayPage(page);
    await enterDesign(page);
    await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
    const tabs = await page.locator('[data-testid^="tray-tab-"]').evaluateAll((nodes) =>
      nodes.map((node) => ({ id: node.dataset.testid, label: node.textContent.trim(), overflowX: node.scrollWidth - node.clientWidth })),
    );
    assert.ok(tabs.length > 0, 'the tray shows no tabs');
    for (const tab of tabs) assert.ok(tab.overflowX <= OVERFLOW_TOLERANCE_PX, `the tray tab "${tab.label}" overflows by ${tab.overflowX}px`);
    await assertNoPageOverflow(page, 'a day page in design mode');
    await shot('long-text-tray');
    await leaveDesign(page);
  } catch (error) {
    failure = error;
  }

  // Every cleanup step runs; a cleanup error never hides the error the flow failed with.
  const cleanup = [() => settled(page, saves), () => (before ? restoreBook(page, before) : null), previousLocale ? () => restoreLocale(page, previousLocale) : null];
  for (const step of cleanup) {
    if (!step) continue;
    try {
      await step();
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure) throw failure;
}
