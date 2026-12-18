import assert from 'node:assert/strict';
import { bookState, LIMITS, openBook, settled, undoAll, waitForTurnEnd, watchSaves } from './book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const SETTLE_MS = 300;
const OVERLAY_MS = 450;
const SWIPE_STEPS = 12;
const SWIPE_PX = 120;
const MIN_PHONE_BAR_TOP_GAP_PX = 0;

const LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const pagesInView = (page) =>
  page.locator('[data-testid="book-page"]').evaluateAll((nodes, layers) =>
    nodes
      .filter((n) => !n.closest(layers))
      .map((n) => {
        const r = n.getBoundingClientRect();
        return { key: n.dataset.pageKey, pageId: n.dataset.pageId ?? null, kind: n.dataset.pageKind, tripId: n.dataset.tripId ?? null, left: r.left, top: r.top, width: r.width, height: r.height };
      }),
  LAYERS);

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

/** Everything a page operation can change in a chapter: the pages and the three document-level lists. */
const chapterFacts = (page) =>
  page.evaluate(async () => {
    const res = await fetch('/api/atlas/journal', { credentials: 'include' });
    const { trips } = await res.json();
    return trips
      .filter((trip) => trip.activeChapter)
      .map((trip) => {
        const doc = JSON.parse(trip.activeChapter.documentJson);
        return { tripId: trip.tripId, fillMode: doc.fillMode, removed: doc.removedDayKeys, generated: doc.generatedDayKeys, pageIds: doc.pages.map((p) => p.id), arranged: doc.pages.map((p) => [p.id, p.arrangedBy]) };
      });
  });

const factsOf = async (page, tripId) => (await chapterFacts(page)).find((f) => f.tripId === tripId);

async function turnUntilView(page, predicate) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const here = await pagesInView(page);
    if (predicate(here)) return here;
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(LIMITS.settleMs);
  }
  return null;
}

const isOpenerSpread = (here) => here.length === 2 && here[0].kind === 'opener' && here[0].pageId && here[1].pageId;

async function flagOf(page, pageId) {
  const flag = page.locator(`[data-testid="page-flag"][data-page-id="${pageId}"]`);
  await flag.waitFor({ timeout: LIMITS.waitMs });
  return flag;
}

async function openAddMenu(page, buttonId) {
  await page.getByTestId(buttonId).click();
  await page.getByTestId('add-page-blank').waitFor({ timeout: LIMITS.waitMs });
}

async function desktop(page, shot) {
  const spread = await turnUntilView(page, isOpenerSpread);
  assert.ok(spread, 'no chapter opener with an editable day page beside it');
  const [opener, day] = spread;
  const tripId = opener.tripId;
  const start = await factsOf(page, tripId);

  await page.getByTestId('design-toggle').click();
  await page.getByTestId('page-flag').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);

  const flags = await page.locator('[data-testid="page-flag"]').evaluateAll((nodes) =>
    nodes.map((n) => ({ pageId: n.dataset.pageId, arrangedBy: n.dataset.arrangedBy, shows: /Arranged by you|Von dir gestaltet/.test(n.textContent ?? ''), box: n.getBoundingClientRect().toJSON() })));
  assert.equal(flags.length, 2, 'a page flag is missing on the spread');
  for (const f of flags) assert.equal(f.shows, f.arrangedBy === 'user', `the "arranged by you" flag does not follow arrangedBy on ${f.pageId}`);
  const pageBoxes = await pagesInView(page);
  for (const f of flags) {
    const owner = pageBoxes.find((p) => p.pageId === f.pageId);
    assert.ok(Math.abs(f.box.bottom - owner.top) < 8, `the flag of ${f.pageId} does not sit on its page's top edge`);
    assert.ok(f.box.top > 0, 'the flag is cut off at the top of the window');
  }
  for (const id of ['add-page-spine', 'add-page-fore-edge']) assert.ok(await page.getByTestId(id).isVisible(), `${id} is not shown in design mode`);
  const frame = await page.getByTestId('book-frame').boundingBox();
  const spine = await page.getByTestId('add-page-spine').boundingBox();
  assert.ok(Math.abs(spine.x + spine.width / 2 - (frame.x + frame.width / 2)) < 4, 'the spine plus is not on the spine');
  await shot('design-flags-plus');

  await openAddMenu(page, 'add-page-spine');
  await page.waitForTimeout(OVERLAY_MS);
  await shot('add-menu');
  await page.getByTestId('add-page-layout').click();
  await page.getByTestId('add-page-back').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(OVERLAY_MS);
  await shot('add-menu-layouts');
  await page.getByTestId('add-page-back').click();
  await page.getByTestId('add-page-blank').click();
  await settled(page, watchSaves(page));
  await page.waitForTimeout(SETTLE_MS);
  const added = await factsOf(page, tripId);
  assert.equal(added.pageIds.length, start.pageIds.length + 1, 'adding a blank page did not add exactly one page');
  const created = added.pageIds.find((id) => !start.pageIds.includes(id));
  const createdFlag = await flagOf(page, created);
  assert.equal(await createdFlag.getAttribute('data-arranged-by'), 'user', 'a page made by hand is not arranged by the user');
  assert.ok((await createdFlag.textContent()).match(/Arranged by you|Von dir gestaltet/), 'the new page has no "arranged by you" flag');

  await createdFlag.getByTestId('page-menu').click();
  await page.getByTestId('page-delete').click();
  const dialog = page.getByRole('alertdialog');
  await dialog.waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(OVERLAY_MS);
  await shot('delete-confirm');
  await page.getByTestId('page-delete-cancel').click();
  await dialog.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  assert.equal((await pagesInView(page)).filter((p) => p.pageId === created).length, 1, 'cancel removed the page');
  await createdFlag.getByTestId('page-menu').click();
  await page.getByTestId('page-delete').click();
  await dialog.waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('page-delete-confirm').click();
  await dialog.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await settled(page, watchSaves(page));
  assert.deepEqual((await factsOf(page, tripId)).pageIds, start.pageIds, 'deleting the new page did not bring the chapter back to its pages');

  const viewNow = await pagesInView(page);
  const stillThere = viewNow.find((p) => p.pageId === day.pageId);
  if (stillThere) {
    await (await flagOf(page, day.pageId)).getByTestId('page-menu').click();
    await page.getByTestId('page-delete').click();
    await dialog.waitFor({ timeout: LIMITS.waitMs });
    await page.getByTestId('page-delete-confirm').click();
    await dialog.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
    await openAddMenu(page, 'add-page-spine');
    assert.ok((await page.locator('[data-testid^="restore-day-"]').count()) >= 1, 'a deleted day page is not offered for restoring');
    await page.waitForTimeout(OVERLAY_MS);
  await shot('restore-menu');
    await page.keyboard.press('Escape');
    await page.getByTestId('design-undo').click();
    await page.waitForFunction((id) => !!document.querySelector(`[data-testid="page-flag"][data-page-id="${id}"]`), day.pageId, { timeout: LIMITS.waitMs });
  }

  const chip = (await flagOf(page, opener.pageId)).getByTestId('fill-mode-chip');
  await chip.click();
  const card = page.getByTestId('fill-mode-card');
  await card.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await card.getByRole('radio').count(), 3, 'the fill mode card does not offer three modes');
  const original = await card.locator('[role="radio"][aria-checked="true"]').getAttribute('data-testid');
  assert.equal(original, `fill-mode-${start.fillMode}`, 'the card does not show the chapter fill mode');
  await page.waitForTimeout(OVERLAY_MS);
  await shot('fill-mode-card');
  await setTheme(page, true);
  await shot('fill-mode-card-dark');
  await setTheme(page, false);
  const other = ['fill-mode-autopilot', 'fill-mode-assist', 'fill-mode-manual'].find((id) => id !== original);
  await card.getByTestId(other).click();
  assert.equal(await card.getByTestId(other).getAttribute('aria-checked'), 'true');
  await shot('fill-mode-card-changed');
  await card.getByTestId(original).click();
  await card.getByTestId('fill-mode-done').click();
  await card.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
}

async function phone(page, shot) {
  const viewport = page.viewportSize();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page scrolls sideways at the phone width');

  const items = page.getByTestId('page-strip-item');
  if ((await page.getByTestId('page-strip').count()) === 0) {
    await page.getByTestId('phone-bar-chapters').click();
    await page.getByTestId('phone-chapter').nth(1).click();
    await waitForTurnEnd(page);
    await page.getByTestId('page-strip').waitFor({ timeout: LIMITS.waitMs });
  }
  const count = await items.count();
  assert.ok(count >= 2, 'the page strip lists no pages');
  await items.nth(Math.min(2, count - 1)).click();
  await waitForTurnEnd(page);
  await page.waitForTimeout(LIMITS.settleMs);

  const header = await page.getByTestId('phone-header').boundingBox();
  const strip = await page.getByTestId('page-strip').boundingBox();
  const bar = await page.getByTestId('phone-bar').boundingBox();
  const book = await page.locator('[data-testid="book-page"]').first().boundingBox();
  assert.ok(header && strip && bar && book, 'a phone chrome part is missing');
  assert.ok(book.y >= header.y + header.height - 1, 'the page lies under the header');
  assert.ok(strip.y >= book.y + book.height - 1, 'the strip lies over the page');
  assert.ok(bar.y >= strip.y + strip.height - 1 - MIN_PHONE_BAR_TOP_GAP_PX, 'the bottom bar lies over the strip');
  assert.ok(bar.y + bar.height <= viewport.height + 1, 'the bottom bar reaches below the screen');
  assert.equal(await page.locator('[data-testid="page-strip-item"][aria-current="page"]').count(), 1, 'the strip does not mark exactly one current page');
  const subtitle = await page.getByTestId('phone-header').locator('small').first().evaluate((el) => ({ text: el.textContent, clipped: el.scrollWidth > el.clientWidth }));
  assert.ok(subtitle.text && !subtitle.clipped, `the header subtitle "${subtitle.text}" is cut off`);
  assert.ok(await page.getByTestId('quick-add-open').isVisible(), 'the quick add is not in the bottom bar');
  assert.equal(await page.getByTestId('phone-header').getByTestId('quick-add-open').count(), 0, 'the quick add is still in the header');
  await shot('phone-read-strip-bar');
  await setTheme(page, true);
  await shot('phone-read-strip-bar-dark');
  await setTheme(page, false);

  await page.getByTestId('phone-bar-chapters').click();
  await page.getByRole('dialog').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(OVERLAY_MS);
  await shot('phone-chapters-sheet');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: LIMITS.waitMs });

  await page.getByTestId('design-toggle').click();
  await page.getByTestId('design-done').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.getByTestId('phone-bar').count(), 0, 'the bottom bar stays while designing');
  assert.ok(await page.getByTestId('add-page-strip').isVisible(), 'the strip has no plus in design mode');
  assert.ok(await page.getByTestId('page-menu').isVisible(), 'the header has no page menu in design mode');
  const designSubtitle = await page.getByTestId('phone-header').locator('small').first().evaluate((el) => ({ text: el.textContent, clipped: el.scrollWidth > el.clientWidth }));
  assert.ok(designSubtitle.text && !designSubtitle.clipped, `the design header subtitle "${designSubtitle.text}" is cut off`);
  await shot('phone-design');
  await page.getByTestId('add-page-strip').click();
  await page.getByTestId('add-page-blank').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(OVERLAY_MS);
  await shot('phone-add-menu');
  await page.keyboard.press('Escape');
  await page.getByTestId('design-done').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });

  const photo = page.getByRole('button', { name: /photo|foto/i }).filter({ has: page.locator('img') }).first();
  if ((await photo.count()) > 0 && (await photo.isVisible().catch(() => false))) {
    const before = (await pagesInView(page))[0].key;
    const box = await photo.boundingBox();
    const from = { x: box.x + box.width * 0.75, y: box.y + box.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= SWIPE_STEPS; i += 1) await page.mouse.move(from.x - (SWIPE_PX * i) / SWIPE_STEPS, from.y);
    await page.mouse.up();
    await waitForTurnEnd(page);
    await page.waitForTimeout(LIMITS.settleMs);
    assert.notEqual((await pagesInView(page))[0].key, before, 'a swipe that starts on a photo did not turn the page');
    assert.equal(await page.getByRole('dialog').count(), 0, 'a swipe on a photo opened it');
  }
}

export default async function ({ page, baseUrl, viewport, shot }) {
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const before = await bookState(page);
  const factsBefore = await chapterFacts(page);
  let failure = null;
  try {
    if (viewport.width >= DESKTOP_MIN_WIDTH) await desktop(page, shot);
    else await phone(page, shot);
  } catch (error) {
    failure = error;
  } finally {
    // The demo book must end exactly as it was found, also after a failure.
    await page.keyboard.press('Escape').catch(() => {});
    await setTheme(page, false).catch(() => {});
    if ((await page.getByTestId('design-undo').count()) === 0) await page.getByTestId('design-toggle').click().catch(() => {});
    await undoAll(page);
    await settled(page, saves);
  }
  assert.deepEqual(await bookState(page), before, 'the flow did not leave the demo book as it found it');
  assert.deepEqual(await chapterFacts(page), factsBefore, 'the flow changed a chapter fill mode, removed day or generated day key');
  if (failure) throw failure;
}
