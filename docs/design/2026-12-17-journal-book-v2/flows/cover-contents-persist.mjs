import assert from 'node:assert/strict';
import { LIMITS, openBook, waitForTurnEnd } from './book.mjs';

const BOOK_ENDPOINT = '/api/atlas/journal/book';
const DESKTOP_MIN_WIDTH = 1024;
const SAVE_WAIT_MS = 8000;
const POLL_MS = 150;
const TITLE_MAX = 80;
const NEW_HEADING = 'Unsere Tage, geordnet';
const LONG_TRIP_DAYS = 14;
const ROW_PROBE_FILLERS = 14;
const OVERFLOW_ROWS = 2;
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const DAY_MS = 24 * 60 * 60 * 1000;
const LONG_TRIP_BEFORE_TODAY_DAYS = 8;
const FILLER_YEARS_AHEAD = 4;
const SAVE_DEBOUNCE_MS = 1200;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Contains the server's today and starts a week before it, so it sorts before the demo's current trip and its fold-out is the open one. */
const longTripAround = (today) => {
  const ms = Date.parse(`${today}T00:00:00Z`);
  return { title: 'Zz long fold-out', startDate: isoDay(ms - LONG_TRIP_BEFORE_TODAY_DAYS * DAY_MS), endDate: isoDay(ms + (LONG_TRIP_DAYS - LONG_TRIP_BEFORE_TODAY_DAYS - 1) * DAY_MS) };
};
const fillerAfter = (today, n) => {
  const day = isoDay(Date.parse(`${today}T00:00:00Z`) + FILLER_YEARS_AHEAD * 366 * DAY_MS + n * DAY_MS);
  return { title: `Zz filler ${n}`, startDate: day, endDate: day };
};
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

/** The flow's own trips go through the API and are deleted again; the demo must end with the trips it started with. */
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

const tripIds = async (page) => (await api(page, 'GET', '/api/trips')).map((trip) => trip.id).sort();

/** Whatever the flow hid or renamed on its own trips leaves the book first, so a failure half-way does not leave entries for trips that are gone. */
async function dropChapterEntries(page, ids) {
  const current = await api(page, 'GET', '/api/atlas/journal/book');
  const doc = JSON.parse(current.documentJson);
  if (!ids.some((id) => id in doc.contents.chapters)) return;
  for (const id of ids) delete doc.contents.chapters[id];
  await api(page, 'PUT', '/api/atlas/journal/book', { documentJson: JSON.stringify(doc), expectedRevision: current.revision });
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

const contentsRowsInView = (page) =>
  page.locator('[data-testid="contents-row"]').evaluateAll((nodes, layers) => nodes.filter((n) => !n.closest(layers)).length, TURN_LAYERS);

/** Rows on the first contents page and rows on the contents pages after it, as design mode lays them out. */
async function contentsRowSplit(page, desktop) {
  await reloadToCover(page);
  await openContents(page, desktop);
  await enterDesign(page);
  await page.waitForTimeout(LIMITS.settleMs);
  const first = await contentsRowsInView(page);
  let after = 0;
  for (let turn = 0; turn < LIMITS.maxTurns; turn += 1) {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(LIMITS.settleMs);
    const here = await contentsRowsInView(page);
    if (here === 0) break;
    after += here;
  }
  await leaveDesign(page);
  return { first, after };
}

async function reloadToCover(page) {
  await page.reload();
  await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('book-cover-face').waitFor({ timeout: LIMITS.waitMs });
}

/** Writes the book back as it was found, after a failure too. Leaving the journal first stops a pending autosave from overwriting it. */
async function restoreBook(page, baseUrl, original) {
  await page.waitForTimeout(SAVE_DEBOUNCE_MS);
  await page.goto(`${baseUrl}/settings`);
  const current = await api(page, 'GET', BOOK_ENDPOINT);
  if (current.documentJson === original) return;
  await api(page, 'PUT', BOOK_ENDPOINT, { documentJson: original, expectedRevision: current.revision });
}

export default async function (context) {
  const { page, baseUrl } = context;
  await openBook(page, baseUrl);
  const original = (await api(page, 'GET', BOOK_ENDPOINT)).documentJson;
  try {
    await persist(context);
  } finally {
    await restoreBook(page, baseUrl, original);
  }
}

async function persist({ page, baseUrl, viewport, shot }) {
  const desktop = viewport.width >= DESKTOP_MIN_WIDTH;
  await openBook(page, baseUrl);

  const before = await readBook(page);
  assert.equal(before.bookplate.nameOverride, undefined, 'demo precondition: the bookplate already has its own wording');
  assert.deepEqual(before.contents.decor, [], 'demo precondition: the contents page already has decor');
  assert.ok(before.cover.front === 'photo' && !before.cover.photoAttachmentId, 'demo precondition: the cover must be a photo front without a photo');
  const existing = new Set(await tripIds(page));
  const stale = Object.keys(before.contents.chapters).filter((id) => !existing.has(id));
  assert.deepEqual(stale, [], 'demo precondition: the contents hold entries for trips that no longer exist');
  const originalLinen = before.cover.linen;
  const linen = originalLinen === 'navy' ? 'oxblood' : 'navy';
  const originalTitle = before.cover.title;

  // The cover: materials beside the book (in the footer on a phone), typing on the cover.
  await enterDesign(page);
  const toolbox = page.getByTestId('tray');
  await toolbox.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await toolbox.locator('[role=tab][aria-selected=true]').getAttribute('data-testid'), 'tray-tab-material', 'the cover toolbox does not open on Material');
  assert.equal(await page.getByTestId('material-samples').count(), 0, 'material samples still show beside or under the cover');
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

  await page.getByTestId('tray-tab-material').click();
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
  await page.locator('[data-testid="book-contents"] ~ * [data-element-type="sticker"]').first().waitFor({ timeout: LIMITS.waitMs });
  await until(page, 'the decor sticker', (book) => book.contents.decor.length === 1 && book.contents.decor[0].type === 'sticker');
  await shot('contents-design');

  // A reload brings back all of it, and read mode draws the decor through the same element views.
  await reloadToCover(page);
  assert.equal(await page.getByTestId('book-cover-face').getAttribute('data-linen'), linen, 'the linen did not survive a reload');
  assert.equal(await page.getByTestId('book-cover-title').textContent(), LONG_TITLE.slice(0, TITLE_MAX), 'the title did not survive a reload');
  await openContents(page, desktop);
  assert.equal((await page.getByTestId('book-contents').locator('h3').textContent()).trim(), NEW_HEADING, 'the contents heading did not survive a reload');
  assert.equal(await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)[data-page-kind="contents"] [data-element-type="sticker"]').count(), 1, 'the contents decor is not drawn in read mode');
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
  const sticker = page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)[data-page-kind="contents"] [data-element-type="sticker"]').first();
  await sticker.click();
  await page.keyboard.press('Delete');
  await typeInto(page, 'contents-heading', '');
  await page.keyboard.press('ArrowLeft');
  await waitForTurnEnd(page);
  if (!desktop) {
    await page.keyboard.press('ArrowLeft');
    await waitForTurnEnd(page);
  }
  await page.getByTestId('tray-tab-material').click();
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

  await fitsContentsPage(page, { baseUrl, desktop, shot, before });
}

/**
 * The contents page keeps its promises with more in it than the demo holds: an open chapter with more days than fit shows its
 * "+N more" row with the dedication still empty, and hidden chapters that overflow a full page fold into one row that shows them again.
 */
async function fitsContentsPage(page, { desktop, shot, before }) {
  const tripsBefore = await tripIds(page);
  const today = (await api(page, 'GET', '/api/atlas/journal')).today;
  const longTrip = longTripAround(today);
  const made = [];
  try {
    made.push((await api(page, 'POST', '/api/trips', longTrip)).id);
    await reloadToCover(page);
    await openContents(page, desktop);

    // With more than six chapters the days setting follows the auto rule and lists none, so the open chapter's days are asked for.
    await enterDesign(page);
    await page.getByTestId('contents-days-current').click();
    assert.match((await page.locator('[data-testid="contents-row"][data-open="true"]').first().textContent()) ?? '', new RegExp(longTrip.title), 'the open chapter is not the long trip; the demo has another trip around today');
    assert.equal(await page.getByTestId('contents-dedication').evaluate((node) => node.closest('[data-dedication-slot]').getAttribute('data-in-flow')), 'false', 'an empty dedication takes room in the flow');
    const more = page.getByTestId('contents-more-days');
    await more.waitFor({ timeout: LIMITS.waitMs });
    const clipped = await more.evaluate((node) => {
      const list = node.closest('ol').getBoundingClientRect();
      const row = node.getBoundingClientRect();
      return row.bottom - list.bottom;
    });
    assert.ok(clipped <= 1, `the "+N more" row is cut off by ${clipped}px while designing`);
    assert.ok((await page.getByTestId('contents-day').count()) > 0 && (await page.getByTestId('contents-day').count()) < LONG_TRIP_DAYS, 'the fold-out does not show a part of the days');
    await shot('contents-fold-out-room');
    await page.getByTestId('design-undo').click();
    await leaveDesign(page);

    // A full first contents page plus two rows after it, whatever the demo holds: the two hidden ones no longer fit under the full page.
    const fillers = [];
    for (let n = 1; n <= ROW_PROBE_FILLERS; n += 1) fillers.push((await api(page, 'POST', '/api/trips', fillerAfter(today, n))).id);
    made.push(...fillers);
    const split = await contentsRowSplit(page, desktop);
    const surplus = split.after - OVERFLOW_ROWS;
    assert.ok(surplus >= 0 && surplus <= ROW_PROBE_FILLERS - OVERFLOW_ROWS, `${ROW_PROBE_FILLERS} fillers leave ${split.after} rows after a first page of ${split.first}`);
    const extra = fillers.splice(fillers.length - surplus, surplus);
    await dropChapterEntries(page, extra);
    for (const id of extra.reverse()) {
      await api(page, 'DELETE', `/api/trips/${id}`);
      made.splice(made.indexOf(id), 1);
    }
    const lastFiller = fillers.length;
    await reloadToCover(page);
    await openContents(page, desktop);
    await enterDesign(page);
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    for (const n of [lastFiller - 1, lastFiller]) {
      const row = page.getByTestId('contents-row').filter({ hasText: fillerAfter(today, n).title });
      await row.click();
      await row.getByTestId('contents-hide').click();
    }
    const folded = page.getByTestId('contents-hidden-more');
    await folded.waitFor({ timeout: LIMITS.waitMs });
    const cut = await folded.evaluate((node) => node.getBoundingClientRect().bottom - node.closest('ol').getBoundingClientRect().bottom);
    assert.ok(cut <= 1, `the folded hidden row is cut off by ${cut}px`);
    await shot('contents-hidden-collapsed');
    await folded.getByRole('button').click();
    await page.getByRole('menuitem').first().waitFor({ timeout: LIMITS.waitMs });
    await shot('contents-hidden-menu');
    await page.getByRole('menuitem').first().click();
    await until(page, 'a hidden chapter shown again', (book) => Object.values(book.contents.chapters).filter((entry) => entry.hidden).length === 1);
    const stillHidden = page.locator('[data-testid="contents-row"][data-hidden="true"]');
    assert.equal(await stillHidden.count(), 1, 'the other hidden chapter is not a row on the page');
    await stillHidden.getByTestId('contents-show-again').click();
    await until(page, 'every chapter shown again', (book) => Object.values(book.contents.chapters).every((entry) => !entry.hidden));
  } finally {
    await page.waitForTimeout(SAVE_DEBOUNCE_MS);
    await dropChapterEntries(page, made);
    for (const id of [...made].reverse()) await api(page, 'DELETE', `/api/trips/${id}`);
  }

  await reloadToCover(page);
  assert.deepEqual(await tripIds(page), tripsBefore, 'the demo trips are not as they were');
  assert.deepEqual(await readBook(page), before, 'the book is not as it was after the room check');
}

