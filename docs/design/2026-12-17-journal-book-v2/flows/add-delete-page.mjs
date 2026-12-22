import assert from 'node:assert/strict';
import { closeSheet, jumpToRail, openSheet, railCount, railItems, sheetOf } from '../../2026-12-20-journal-phone-topbar/flows/pageSheet.mjs';
import { assertBookRestored, assertOpaque, bookState, LIMITS, openBook, settled, undoAll, waitForTurnEnd, watchSaves } from './book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const SETTLE_MS = 300;
const SLIP_TUCK_PX = 6;
const SLIP_HEADER_GAP_PX = 4;
const SWIPE_STEPS = 12;
const SWIPE_PX = 120;
const MIN_FLAG_HEIGHT_PX = 28;
const MIN_PLUS_SIZE_PX = 28;
const MIN_PLUS_HIT_PX = 44;
/** Layout rounding: a 28 px box can measure 27.9999. */
const SUBPIXEL_PX = 0.01;
const MENU_ITEMS = [/Change layout|Layout ändern/, /Arrange again|Neu anordnen/, /Duplicate page|Seite duplizieren/, /Move earlier|Weiter nach vorn/, /Move later|Weiter nach hinten/, /Delete page|Seite löschen/];
const EMPTY_PAGE = /Empty, pick a layout|Leer, wähle ein Layout/;

const LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const pagesInView = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) =>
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

/** The saved elements of every day page of a trip's chapter that holds both a stamp and a photo. */
const stampPhotoDayPages = (page, tripId) =>
  page.evaluate(async (id) => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    const doc = JSON.parse(trips.find((trip) => trip.tripId === id).activeChapter.documentJson);
    return doc.pages
      .filter((p) => p.kind === 'day' && p.dayId && p.elements.some((e) => e.type === 'stamp') && p.elements.some((e) => e.type === 'photo'))
      .map((p) => ({ pageId: p.id, dayId: p.dayId, elementIds: p.elements.map((e) => e.id).sort() }));
  }, tripId);

/** Seed-independent targets: the chapter whose opener faces a day page and that holds a stamp-and-photo day page, and a chapter with any photo. */
const demoTargets = (page) =>
  page.evaluate(async () => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    const chapters = trips.filter((trip) => trip.activeChapter?.canEdit).map((trip) => ({ trip, pages: JSON.parse(trip.activeChapter.documentJson).pages }));
    const has = (p, type) => p.elements.some((e) => e.type === type);
    const stampPhoto = chapters.find(({ pages }) => pages[1]?.kind === 'day' && pages.some((p) => p.kind === 'day' && p.dayId && has(p, 'stamp') && has(p, 'photo')));
    const photo = chapters.find(({ pages }) => pages.some((p) => has(p, 'photo')));
    return { stampPhotoTripId: stampPhoto?.trip.tripId ?? null, photoTitle: photo?.trip.title ?? null };
  });

const factsOf = async (page, tripId) => (await chapterFacts(page)).find((f) => f.tripId === tripId);

async function turnUntilView(page, predicate, key = 'ArrowRight') {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const here = await pagesInView(page);
    if (predicate(here)) return here;
    await page.keyboard.press(key);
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

/** A chapter whose first dated day lies after the server's today: its title and the days to go. */
const upcomingTrip = (page) =>
  page.evaluate(async () => {
    const { trips, today } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    const first = (trip) => (trip.days ?? []).map((d) => d.date).filter(Boolean).sort()[0];
    const ahead = trips.find((trip) => trip.activeChapter && first(trip) && first(trip) > today);
    if (!ahead) return null;
    return { title: ahead.title, days: Math.round((Date.parse(first(ahead)) - Date.parse(today)) / 86400000) };
  });

async function upcomingChapter(page, shot) {
  const ahead = await upcomingTrip(page);
  assert.ok(ahead, 'the demo book has no chapter that starts after today');
  await page.getByTestId('read-toggle').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('contents-tab').first().click();
  await waitForTurnEnd(page);
  await page.getByTestId('contents-row').filter({ hasText: ahead.title }).getByRole('button').first().click();
  await waitForTurnEnd(page);
  await page.getByTestId('upcoming-starts').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.settleMs);
  const starts = await page.getByTestId('upcoming-starts').textContent();
  assert.ok(starts.includes(ahead.title) && starts.includes(String(ahead.days)), `the pill says "${starts}", not ${ahead.days} days of ${ahead.title}`);
  assert.ok(await page.getByTestId('upcoming-share').isVisible(), 'the share slip is missing');
  assert.equal(await page.getByTestId('upcoming-starts').evaluate((node) => node.tagName), 'SPAN', 'the slip is a control while reading');
  const leaf = await page.getByTestId('book-leaf-left').boundingBox();
  const slips = await page.getByTestId('upcoming-starts').boundingBox();
  assert.ok(slips.y + slips.height <= leaf.y + SLIP_TUCK_PX, 'the slip lies on the page, not tucked under its top edge');
  assert.ok(slips.y < leaf.y, 'the slip does not rise above the page top');
  const headerBox = await page.locator('header').first().boundingBox();
  const headerBottom = headerBox.y + headerBox.height;
  assert.ok(slips.y >= headerBottom + SLIP_HEADER_GAP_PX, `the slip (top ${slips.y}) is flush against the app header (bottom ${headerBottom})`);
  await shot('upcoming-slips');

  await page.getByTestId('design-toggle').click();
  await page.getByTestId('page-flag').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.settleMs);
  const slipDesign = page.getByTestId('upcoming-starts');
  assert.equal(await slipDesign.evaluate((node) => node.tagName), 'BUTTON', 'the slip is not a button while designing');
  for (const { side, leaf, slips, flags } of await leafBands(page)) {
    assert.ok(slips.length > 0 && flags.length > 0, `the ${side} page has ${slips.length} slips and ${flags.length} flags to compare`);
    for (const box of [...slips, ...flags]) {
      assert.ok(box.y < leaf.y, `a slip or flag on the ${side} page does not rise above the page top`);
      assert.ok(box.y + box.h <= leaf.y + SLIP_TUCK_PX, `a slip or flag on the ${side} page lies on the page, not in the band above it`);
    }
    for (const slip of slips) {
      for (const flag of flags) assert.ok(!intersects(slip, flag), `a slip lies on the ${side} page's flag (${JSON.stringify(slip)} / ${JSON.stringify(flag)})`);
    }
  }
  await slipDesign.click();
  await page.getByRole('tooltip').waitFor({ timeout: LIMITS.waitMs });
  await shot('upcoming-slips-design');
  await page.keyboard.press('Escape');
}

const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Per page of the spread: the page box, and the boxes of the slips and the page flags that hang on it. */
const leafBands = (page) =>
  page.evaluate(() => {
    const box = (node) => {
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    return ['left', 'right'].flatMap((side) => {
      const leaf = document.querySelector(`[data-testid="book-leaf-${side}"]`);
      if (!leaf) return [];
      return [{
        side,
        leaf: box(leaf),
        slips: [...leaf.querySelectorAll('[data-testid^="upcoming-"]')].map(box),
        flags: [...leaf.querySelectorAll('[data-testid="page-flag"]')].map(box),
      }];
    });
  });

/** A day page with a stamp and a photo goes away and comes back through undo: the server must take the restored page and all its elements. */
async function deleteThenUndoStampPhotoPage(page, tripId) {
  const [target] = await stampPhotoDayPages(page, tripId);
  assert.ok(target, 'no day page of the chapter holds a stamp and a photo');
  const view = await turnUntilView(page, (here) => here.some((p) => p.pageId === target.pageId));
  assert.ok(view, 'the day page with a stamp and a photo is not reachable');
  const saves = watchSaves(page);

  await (await flagOf(page, target.pageId)).getByTestId('page-menu').click();
  await page.getByTestId('page-delete').click();
  await page.getByRole('alertdialog').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('page-delete-confirm').click();
  await page.getByRole('alertdialog').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await settled(page, saves);
  const deleted = await factsOf(page, tripId);
  assert.ok(!deleted.pageIds.includes(target.pageId), 'the saved chapter still holds the deleted day page');
  assert.ok(deleted.removed.includes(target.dayId), 'the deleted day is not in removedDayKeys');

  await page.getByTestId('design-undo').click();
  await settled(page, saves);
  const restored = await factsOf(page, tripId);
  assert.ok(restored.pageIds.includes(target.pageId), 'undo of the delete was not saved: the day page is still gone');
  assert.ok(!restored.removed.includes(target.dayId), 'undo of the delete left the day in removedDayKeys');
  const [again] = (await stampPhotoDayPages(page, tripId)).filter((p) => p.pageId === target.pageId);
  assert.deepEqual(again?.elementIds, target.elementIds, 'the restored day page lost elements');

  const back = await turnUntilView(page, isOpenerSpread, 'ArrowLeft');
  assert.ok(back, 'the book did not turn back to the chapter opener');
}

async function desktop(page, shot) {
  const { stampPhotoTripId } = await demoTargets(page);
  assert.ok(stampPhotoTripId, 'demo precondition: no chapter whose opener faces a day page and that holds a day page with a stamp and a photo (seed.py stamps one)');
  const spread = await turnUntilView(page, (here) => isOpenerSpread(here) && here[0].tripId === stampPhotoTripId);
  assert.ok(spread, 'the opener of the stamp-and-photo chapter is not reachable');
  const [opener, day] = spread;
  const tripId = opener.tripId;
  const start = await factsOf(page, tripId);

  await page.getByTestId('design-toggle').click();
  await page.getByTestId('page-flag').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);

  const flags = await page.locator('[data-testid="page-flag"]').evaluateAll((nodes) =>
    nodes.map((n) => ({ pageId: n.dataset.pageId, arrangedBy: n.dataset.arrangedBy, shows: /Arranged by you|Von dir gestaltet/.test(n.textContent ?? ''), empty: /Empty, pick a layout|Leer, wähle ein Layout/.test(n.textContent ?? ''), box: n.getBoundingClientRect().toJSON() })));
  assert.equal(flags.length, 2, 'a page flag is missing on the spread');
  for (const f of flags) assert.equal(f.shows, f.arrangedBy === 'user' && !f.empty, `the "arranged by you" flag does not follow arrangedBy on ${f.pageId}`);
  const pageBoxes = await pagesInView(page);
  for (const f of flags) {
    const owner = pageBoxes.find((p) => p.pageId === f.pageId);
    assert.ok(Math.abs(f.box.bottom - owner.top) < 8, `the flag of ${f.pageId} does not sit on its page's top edge`);
    assert.ok(f.box.top > 0, 'the flag is cut off at the top of the window');
  }
  for (const f of flags) assert.ok(f.box.height >= MIN_FLAG_HEIGHT_PX, `the flag of ${f.pageId} is ${f.box.height}px high: too small to read`);
  for (const id of ['add-page-spine', 'add-page-fore-edge']) {
    assert.ok(await page.getByTestId(id).isVisible(), `${id} is not shown in design mode`);
    const plus = await page.getByTestId(id).boundingBox();
    assert.ok(plus.width >= MIN_PLUS_SIZE_PX - SUBPIXEL_PX && plus.height >= MIN_PLUS_SIZE_PX - SUBPIXEL_PX, `${id} is ${plus.width} x ${plus.height}px: too small`);
    const hit = await page.getByTestId(id).evaluate((el) => parseFloat(getComputedStyle(el, '::before').width) * Number(new DOMMatrix(getComputedStyle(el).transform).a));
    // With a mouse the spine button takes presses on itself only: the today ribbon's tail hangs right beside it.
    assert.ok(hit >= (id === 'add-page-spine' ? MIN_PLUS_SIZE_PX : MIN_PLUS_HIT_PX) - 1, `${id} has a ${hit}px touch target`);
  }
  const frame = await page.getByTestId('book-frame').boundingBox();
  const spine = await page.getByTestId('add-page-spine').boundingBox();
  assert.ok(Math.abs(spine.x + spine.width / 2 - (frame.x + frame.width / 2)) < 4, 'the spine plus is not on the spine');
  await shot('design-flags-plus');

  const dayFlag = await flagOf(page, day.pageId);
  await dayFlag.getByTestId('page-menu').click();
  const menu = page.getByRole('menu');
  await menu.waitFor({ timeout: LIMITS.waitMs });
  await assertOpaque(page, menu, 'the page menu');
  const names = (await menu.getByRole('menuitem').allTextContents()).map((text) => text.trim());
  const order = MENU_ITEMS.map((item) => names.findIndex((name) => item.test(name))).filter((at) => at >= 0);
  assert.deepEqual(order, [...order].sort((x, y) => x - y), `the page menu items are out of order: ${names.join(' | ')}`);
  assert.ok(order.length >= MENU_ITEMS.length - 1, `the page menu lacks items: ${names.join(' | ')}`);
  assert.ok(MENU_ITEMS.at(-1).test(names.at(-1)), 'Delete page is not last in the page menu');
  await shot('flag-menu');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached', timeout: LIMITS.waitMs });

  await page.getByTestId('tray-tab-decor').click();
  await dayFlag.getByTestId('page-menu').click();
  await page.getByTestId('page-change-layout').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="tray-tab-layouts"]')?.getAttribute('aria-selected') === 'true', null, { timeout: LIMITS.waitMs });

  await dayFlag.getByTestId('page-menu').click();
  await page.getByTestId('page-delete').click();
  const dayDialog = page.getByRole('alertdialog');
  await dayDialog.waitFor({ timeout: LIMITS.waitMs });
  await assertOpaque(page, dayDialog, 'the delete dialog');
  for (const id of ['page-delete-restorable', 'page-delete-cancel', 'page-delete-confirm']) assert.ok(await dayDialog.getByTestId(id).isVisible(), `the day delete dialog lacks ${id}`);
  assert.match(await dayDialog.textContent(), /Share links|Freigabelinks/, 'the day delete dialog does not warn about share links');
  await shot('delete-confirm-day');
  await page.getByTestId('page-delete-cancel').click();
  await dayDialog.waitFor({ state: 'detached', timeout: LIMITS.waitMs });

  await openAddMenu(page, 'add-page-spine');
  await page.waitForTimeout(LIMITS.overlayMs);
  await shot('add-menu');
  await page.getByTestId('add-page-layout').click();
  await page.getByTestId('add-page-back').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.overlayMs);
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
  assert.match(await createdFlag.textContent(), EMPTY_PAGE, 'a blank page made by hand does not say it is empty');

  await createdFlag.getByTestId('page-menu').click();
  await page.getByTestId('page-delete').click();
  const dialog = page.getByRole('alertdialog');
  await dialog.waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.overlayMs);
  await shot('delete-confirm-custom');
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
  assert.ok(viewNow.some((p) => p.pageId === day.pageId), 'the day page is no longer on the spread after the custom page was deleted');
  await (await flagOf(page, day.pageId)).getByTestId('page-menu').click();
  await page.getByTestId('page-delete').click();
  await dialog.waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('page-delete-confirm').click();
  await dialog.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await openAddMenu(page, 'add-page-spine');
  assert.ok((await page.locator('[data-testid^="restore-day-"]').count()) >= 1, 'a deleted day page is not offered for restoring');
  await page.waitForTimeout(LIMITS.overlayMs);
  await shot('restore-menu');
  await page.keyboard.press('Escape');
  await page.getByTestId('design-undo').click();
  await page.waitForFunction((id) => !!document.querySelector(`[data-testid="page-flag"][data-page-id="${id}"]`), day.pageId, { timeout: LIMITS.waitMs });

  await deleteThenUndoStampPhotoPage(page, tripId);

  const chip = (await flagOf(page, opener.pageId)).getByTestId('fill-mode-chip');
  await chip.click();
  const card = page.getByTestId('fill-mode-card');
  await card.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await card.getByRole('radio').count(), 3, 'the fill mode card does not offer three modes');
  const original = await card.locator('[role="radio"][aria-checked="true"]').getAttribute('data-testid');
  assert.equal(original, `fill-mode-${start.fillMode}`, 'the card does not show the chapter fill mode');
  await page.waitForTimeout(LIMITS.overlayMs);
  assert.equal(((await card.getByTestId('fill-mode-footer').textContent()).match(/\d+/g) ?? []).length, 2, 'the fill card footer does not state both counts');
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

  await upcomingChapter(page, shot);
}

async function phone(page, shot) {
  const viewport = page.viewportSize();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page scrolls sideways at the phone width');

  if ((await page.getByTestId('page-counter').locator('svg').count()) > 0) {
    await openSheet(page);
    await sheetOf(page).getByTestId('page-sheet-chapters').click();
    const { photoTitle } = await demoTargets(page);
    assert.ok(photoTitle, 'demo precondition: no chapter holds a photo');
    await sheetOf(page).getByTestId('phone-chapter').filter({ hasText: photoTitle }).first().click();
    await sheetOf(page).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
  }
  const sheet = await openSheet(page);
  const items = railItems(page);
  const count = await items.count();
  assert.ok(count >= 2, 'the page rail lists no pages');
  assert.ok(await items.first().evaluate((n) => !!n.querySelector('svg')), 'the rail does not start with the opener icon');
  const boxes = await items.evaluateAll((nodes) => nodes.map((n) => ({ label: n.getAttribute('aria-label'), text: n.textContent.trim(), icon: !!n.querySelector('svg') })));
  for (const box of boxes) assert.ok(box.label && (box.text || box.icon), `a rail box is empty or unnamed: ${JSON.stringify(box)}`);
  assert.equal(await sheet.getByTestId('page-rail-item').and(page.locator('[aria-current="page"]')).count(), 1, 'the rail does not mark exactly one current page');
  await shot('phone-sheet-read');
  assert.equal(await sheet.getByTestId('add-page-sheet').count(), 0, 'the read sheet offers adding a page');
  await closeSheet(page);
  await jumpToRail(page, Math.min(2, count - 1));

  const header = await page.getByTestId('phone-header').boundingBox();
  const book = await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').first().boundingBox();
  assert.ok(header && book, 'a phone chrome part is missing');
  assert.ok(book.y >= header.y + header.height - 1, 'the page lies under the header');
  assert.equal(await page.getByTestId('page-strip').count(), 0, 'the page strip is still drawn');
  assert.equal(await page.getByTestId('phone-bar').count(), 0, 'the bottom bar is still drawn');
  assert.ok(book.y + book.height <= viewport.height, 'the book reaches below the screen');
  const subtitle = await page.getByTestId('phone-header').locator('small').first().evaluate((el) => ({ text: el.textContent, clipped: el.scrollWidth > el.clientWidth })).catch(() => null);
  if (subtitle) assert.ok(subtitle.text && !subtitle.clipped, `the header subtitle "${subtitle.text}" is cut off`);
  assert.ok(await page.getByTestId('phone-header').getByTestId('quick-add-open').isVisible(), 'the quick add is not in the phone header');
  await shot('phone-read');
  const quick = page.getByTestId('quick-add-open');
  const paper = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.background = 'var(--book-pop)';
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
  assert.equal(await quick.evaluate((el) => getComputedStyle(el).backgroundColor), paper, 'the phone quick add is not a paper button');
  await quick.click();
  const popover = page.locator('[data-radix-popper-content-wrapper] .atlas-popover');
  await popover.waitFor({ timeout: LIMITS.waitMs });
  await assertOpaque(page, popover, 'the quick add popover');
  const popoverBox = await popover.boundingBox();
  const quickBox = await quick.boundingBox();
  assert.ok(popoverBox.y >= quickBox.y + quickBox.height - 1, 'the quick add popover is not below its button');
  await shot('phone-quick-add-popover');
  await page.keyboard.press('Escape');
  await popover.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await setTheme(page, true);
  await shot('phone-read-dark');
  await setTheme(page, false);

  await openSheet(page);
  await sheetOf(page).getByTestId('page-sheet-chapters').click();
  await page.waitForTimeout(LIMITS.overlayMs);
  await shot('phone-chapters-sheet');
  await closeSheet(page);

  await page.getByTestId('design-toggle').click();
  await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  assert.equal(await page.getByTestId('page-menu').count(), 0, 'a page menu is drawn outside the sheet');
  assert.equal(await page.getByTestId('phone-header').locator('small').count(), 0, 'the design bar still carries a title or subtitle');
  await shot('phone-design');
  const design = await openSheet(page);
  assert.ok(await design.getByTestId('add-page-sheet').isVisible(), 'the design sheet has no add button');
  for (const id of ['page-move-earlier', 'page-move-later', 'page-delete', 'page-duplicate']) assert.ok(await design.getByTestId(id).isVisible(), `the design sheet lacks ${id}`);
  await shot('phone-design-sheet');
  await design.getByTestId('add-page-sheet').click();
  await page.getByTestId('add-page-blank').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.overlayMs);
  await shot('phone-add-menu');
  await page.keyboard.press('Escape');
  await closeSheet(page);
  await page.getByTestId('read-toggle').click();
  await page.locator('[data-testid="read-toggle"][aria-checked="true"]').waitFor({ timeout: LIMITS.waitMs });

  let photo = null;
  for (let at = 0; at < count && !photo; at += 1) {
    await jumpToRail(page, at);
    const candidate = page.getByRole('button', { name: /photo|foto/i }).filter({ has: page.locator('img') }).first();
    if (await candidate.isVisible().catch(() => false)) photo = candidate;
  }
  assert.ok(photo, 'no page of the chapter shows a photo to swipe on');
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

export default async function ({ page, baseUrl, viewport, shot }) {
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  page.on('response', async (response) => {
    if (response.request().method() === 'PUT' && response.status() >= 400) console.error(`save rejected (${response.status()}): ${(await response.text().catch(() => '')).slice(0, 400)}`);
  });
  const before = await bookState(page);
  const factsBefore = await chapterFacts(page);
  let failure = null;
  try {
    if (viewport.width >= DESKTOP_MIN_WIDTH) await desktop(page, shot);
    else await phone(page, shot);
  } catch (error) {
    failure = error;
    console.error(error.stack ?? error.message);
  } finally {
    // The demo book must end exactly as it was found, also after a failure.
    await page.keyboard.press('Escape').catch(() => {});
    await setTheme(page, false).catch(() => {});
    if ((await page.getByTestId('design-undo').count()) === 0) await page.getByTestId('design-toggle').click().catch(() => {});
    await undoAll(page);
    await settled(page, saves);
  }
  await assertBookRestored(page, before);
  assert.deepEqual(await chapterFacts(page), factsBefore, 'the flow changed a chapter fill mode, removed day or generated day key');
  if (failure) throw failure;
}
