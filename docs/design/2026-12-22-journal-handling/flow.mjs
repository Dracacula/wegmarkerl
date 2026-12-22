import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, movedOnPage, openBook, placeOnPage, settled, stableBox, turn, undoAll, waitForTurnEnd, watchSaves } from '../2026-12-17-journal-book-v2/flows/book.mjs';

/** Journal handling (approved 2026-12-22): fixed toolbox height, select before moving, the curl turns, stickies cross the spine, the movable ribbon. */
const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
/** A press right after another one counts as a double press; wait past that before the next. */
const RESCALE_WAIT_MS = 700;
const STEP_MS = 16;
const DRAG_STEPS = 14;
const ITEM_DRAG = { x: 36, y: 40 };
const STILL_PX = 1;
const DRAG_TOLERANCE_PX = 12;
const SIZE_TOLERANCE_PX = 0.5;
const PERSIST_TOLERANCE_PCT = 0.6;
const RIBBON_SHIFT_PX = 90;
const RIBBON_MIN_MOVE_PX = 40;
const SWIPE_PX = 220;
/** In page widths. A full turn is two, so this completes at any speed; a shorter drag turns only as a flick, which a busy computer is too slow for. */
const PAST_HALF_TURN = 1.4;
const SPOT_GRID = 14;
const SPINE_OVERHANG = 0.5;
const STICKY = { id: 'flow-handling-sticky', kind: 'sticky', y: 40, w: 24, rotation: 0, tint: 'butter', text: 'Meet at the ferry' };
/** Desktop: on the left page close to the spine, so one short drag to the right takes its centre across. */
const SPINE_START_X = 66;
const SPINE_DRAG_SHARE = 0.26;
const DESIGN = 'lined';
/** Fixtures that hang over the right edge of a right-hand page, so they show on the closed book. */
const PEEK_STICKY = { id: 'flow-handling-peek-sticky', kind: 'sticky', anchor: { frontMatter: 'contents' }, x: 88, y: 30, w: 24, rotation: 0, tint: 'sky', text: 'Over the edge' };
const PEEK_TAB_ID = 'flow-handling-peek-tab';
const TEXT_DRAG_PX = 160;
const SHOT_DIR = process.env.HANDLING_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-journal-handling');
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const bookDto = (page) => page.evaluate(async () => (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json());
const bookDoc = async (page) => JSON.parse((await bookDto(page)).documentJson);
const putBook = (page, expectedRevision, documentJson) =>
  page.evaluate(
    async (body) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      const response = await fetch('/api/atlas/journal/book', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken }, body: JSON.stringify(body) });
      return response.status;
    },
    { expectedRevision, documentJson },
  );

const rawChapters = (page) =>
  page.evaluate(async () => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    return trips.filter((t) => t.activeChapter).map((t) => ({ tripId: t.tripId, chapterId: t.activeChapter.id, revision: t.activeChapter.revision, documentJson: t.activeChapter.documentJson }));
  });

/** The fallback when undo cannot reach a change any more (a reload drops the history). */
async function writeChapters(page, before) {
  const now = new Map((await rawChapters(page)).map((c) => [c.chapterId, c]));
  for (const chapter of before) {
    const current = now.get(chapter.chapterId);
    if (!current || current.documentJson === chapter.documentJson) continue;
    await page.evaluate(async ({ tripId, chapterId, documentJson, expectedRevision }) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      const response = await fetch(`/api/trips/${tripId}/journal/chapter`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken }, body: JSON.stringify({ chapterId, documentJson, expectedRevision }) });
      if (!response.ok) throw new Error(`restoring the chapter failed: ${response.status}`);
    }, { tripId: chapter.tripId, chapterId: chapter.chapterId, documentJson: chapter.documentJson, expectedRevision: current.revision });
  }
}

/** Mouse on the desktop, real touch events through CDP on the phone. */
function pointer(page, touch, cdp) {
  let clock = Date.now() / 1000;
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));
  return {
    async tap({ x, y }) {
      if (!touch) await page.mouse.click(x, y);
      else {
        await send('touchStart', x, y);
        await pause();
        await send('touchEnd', x, y);
      }
      await page.waitForTimeout(RESCALE_WAIT_MS);
    },
    async drag(from, to) {
      const at = (i) => ({ x: from.x + ((to.x - from.x) * i) / DRAG_STEPS, y: from.y + ((to.y - from.y) * i) / DRAG_STEPS });
      if (!touch) {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        for (let i = 1; i <= DRAG_STEPS; i += 1) await page.mouse.move(at(i).x, at(i).y);
        await page.mouse.up();
      } else {
        await send('touchStart', from.x, from.y);
        for (let i = 1; i <= DRAG_STEPS; i += 1) {
          await pause();
          await send('touchMove', at(i).x, at(i).y);
        }
        await send('touchEnd', to.x, to.y);
      }
      await page.waitForTimeout(RESCALE_WAIT_MS);
    },
  };
}

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

const pagesInView = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) =>
    nodes.filter((n) => !n.closest(layers)).map((n) => ({ key: n.dataset.pageKey, pageId: n.dataset.pageId ?? null, tripId: n.dataset.tripId ?? null })), TURN_LAYERS);
const pageKeys = async (page) => (await pagesInView(page)).map((p) => p.key).join('|');

async function turnTo(page, predicate, what) {
  for (let turns = 0; turns <= LIMITS.maxTurns; turns += 1) {
    const here = await pagesInView(page);
    if (predicate(here)) return here;
    if (!(await turn(page, 'next'))) break;
  }
  return assert.fail(`no ${what} in the book`);
}

const emptyPaperSpot = (page) =>
  page.evaluate(([grid, layers]) => {
    const papers = [...document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *)')].filter((n) => !n.closest(layers));
    const paper = papers[papers.length - 1];
    const r = paper.getBoundingClientRect();
    const rects = [];
    const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      rects.push(...range.getClientRects());
    }
    const onText = (x, y) => rects.some((t) => x > t.left - 8 && x < t.right + 8 && y > t.top - 8 && y < t.bottom + 8);
    for (let gy = 1; gy < grid - 1; gy += 1) {
      for (let gx = grid - 2; gx > 1; gx -= 1) {
        const x = r.left + (r.width * gx) / grid;
        const y = r.top + (r.height * gy) / grid;
        const hit = document.elementFromPoint(x, y);
        if (hit && paper.contains(hit) && !hit.closest('[data-element-id], [data-marker-id], button, a, input, textarea') && !onText(x, y)) return { x, y };
      }
    }
    return null;
  }, [SPOT_GRID, TURN_LAYERS]);

/** An item nothing covers; a note is avoided because a press on a selected one starts writing. */
const movableElement = (page) =>
  page.evaluate((layers) => {
    for (const paper of document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *)')) {
      if (paper.closest(layers) || !paper.dataset.pageId) continue;
      const width = paper.getBoundingClientRect().width;
      for (const el of paper.querySelectorAll('[data-element-id]')) {
        if (el.dataset.elementType === 'note') continue;
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (r.width < width * 0.7 && hit?.closest('[data-element-id]') === el) return el.dataset.elementId;
      }
    }
    return null;
  }, TURN_LAYERS);

const assertNoTextSelection = async (page, label) => assert.equal(await page.evaluate(() => String(window.getSelection())), '', `${label}: the drag left text selected`);

async function setDesign(page, on) {
  const id = on ? 'design-toggle' : 'read-toggle';
  const toggle = page.getByTestId(id);
  if ((await toggle.count()) > 0 && (await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click();
  if (on) await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(RESCALE_WAIT_MS);
}

const sizes = async (page) => ({
  toolbox: (await stableBox(page.getByTestId('tray'))).height,
  book: (await stableBox(page.getByTestId('book-frame'))).height,
});

function assertSameSizes(actual, expected, where) {
  for (const part of ['toolbox', 'book']) {
    assert.ok(Math.abs(actual[part] - expected[part]) <= SIZE_TOLERANCE_PX, `${where}: the ${part} is ${actual[part].toFixed(1)}px high, not ${expected[part].toFixed(1)}px`);
  }
}

async function assertSizesInEveryTab(page, expected, label) {
  const ids = await page.getByTestId('tray').getByRole('tab').evaluateAll((nodes) => nodes.map((n) => n.dataset.testid));
  assert.ok(ids.length > 1, `${label}: the toolbox has no tabs to compare`);
  for (const id of ids) {
    await page.getByTestId(id).click();
    await page.waitForTimeout(SETTLE_MS);
    assertSameSizes(await sizes(page), expected, `${label} ${id}`);
  }
}

const chapterTabSizes = (page) =>
  page.getByTestId('chapter-tab').evaluateAll((nodes) => Object.fromEntries(nodes.map((n) => [n.getAttribute('aria-label') ?? n.textContent, [n.offsetWidth, n.offsetHeight]])));

async function chapterTabsKeepTheirSize(page, label) {
  const tabs = page.getByTestId('chapter-tab');
  const count = await tabs.count();
  assert.ok(count > 1, `${label}: fewer than two chapter tabs`);
  const first = await chapterTabSizes(page);
  assert.equal(new Set(Object.values(first).map(([width]) => width)).size, 1, `${label}: chapter tabs differ in width: ${JSON.stringify(first)}`);
  for (let i = 0; i < count; i += 1) {
    await tabs.nth(i).click();
    await waitForTurnEnd(page);
    await page.waitForTimeout(RESCALE_WAIT_MS);
    for (const [name, size] of Object.entries(await chapterTabSizes(page))) {
      if (first[name]) assert.deepEqual(size, first[name], `${label}: the tab "${name}" changed size after opening tab ${i}`);
    }
  }
}

/** A line of running text on the last page on screen, outside any control. */
const textLine = (page) =>
  page.evaluate((layers) => {
    const papers = [...document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *)')].filter((n) => !n.closest(layers));
    for (const paper of papers.reverse()) {
      const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.textContent.trim().length < 20 || node.parentElement.closest('button, a')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const line = range.getClientRects()[0];
        if (!line || line.width < 100) continue;
        const at = { x: line.right - 4, y: line.top + line.height / 2 };
        if (paper.contains(document.elementFromPoint(at.x, at.y))) return at;
      }
    }
    return null;
  }, TURN_LAYERS);

async function dragTurns(page, input, what) {
  const keys = await pageKeys(page);
  const spot = await emptyPaperSpot(page);
  assert.ok(spot, `${what}: no empty paper`);
  await page.mouse.click(spot.x, spot.y);
  await page.waitForTimeout(RESCALE_WAIT_MS);
  assert.equal(await pageKeys(page), keys, `${what}: a click on paper turned the page`);
  const { width } = await stableBox(page.getByTestId('book-leaf-right'));
  await input.drag(spot, { x: spot.x - width * PAST_HALF_TURN, y: spot.y });
  await waitForTurnEnd(page);
  await page.waitForTimeout(RESCALE_WAIT_MS);
  assert.notEqual(await pageKeys(page), keys, `${what}: a mouse drag on paper did not turn the page`);
  await assertNoTextSelection(page, `${what} paper drag`);
  await turn(page, 'prev');
  await page.waitForTimeout(RESCALE_WAIT_MS);
  assert.equal(await pageKeys(page), keys, `${what}: did not get back after the drag`);
}

/** Read mode on a spread with text: the paper drags, a line of text selects, the curl clicks and drags. */
async function turningWithTheMouse(page, input, label) {
  await turnTo(page, (here) => here.length === 2 && here.every((p) => p.pageId), 'open spread');
  let line = await textLine(page);
  for (let turns = 0; turns < LIMITS.maxTurns && !line; turns += 1) {
    if (!(await turn(page, 'next'))) break;
    line = await textLine(page);
  }
  assert.ok(line, `${label}: no line of text to select`);
  await page.waitForTimeout(RESCALE_WAIT_MS);
  const keys = await pageKeys(page);
  await input.drag(line, { x: line.x - TEXT_DRAG_PX, y: line.y });
  await waitForTurnEnd(page);
  assert.equal(await pageKeys(page), keys, `${label}: a drag along a text line turned the page`);
  assert.notEqual(await page.evaluate(() => String(window.getSelection())), '', `${label}: a drag along a text line selected nothing`);
  await page.evaluate(() => window.getSelection().removeAllRanges());

  await dragTurns(page, input, `${label} reading`);

  await page.getByTestId('book-turn-next').click();
  await waitForTurnEnd(page);
  await page.waitForTimeout(RESCALE_WAIT_MS);
  assert.notEqual(await pageKeys(page), keys, `${label}: a click on the curl did not turn the page`);
  const curl = centre(await stableBox(page.getByTestId('book-turn-prev')));
  const paper = await stableBox(page.getByTestId('book-leaf-right'));
  await input.drag(curl, { x: paper.x + paper.width * 0.8, y: curl.y - 20 });
  await waitForTurnEnd(page);
  await page.waitForTimeout(RESCALE_WAIT_MS);
  assert.equal(await pageKeys(page), keys, `${label}: dragging the curl did not turn back`);
}

async function turningWithAFinger(page, input, label) {
  for (const id of ['book-turn-prev', 'book-turn-next']) assert.equal(await page.getByTestId(id).count(), 1, `${label}: ${id} is not there on touch`);
  const keys = await pageKeys(page);
  const spot = await emptyPaperSpot(page);
  assert.ok(spot, `${label}: no empty paper`);
  await input.drag(spot, { x: spot.x - SWIPE_PX, y: spot.y });
  await waitForTurnEnd(page);
  assert.notEqual(await pageKeys(page), keys, `${label}: a finger swipe on empty paper did not turn the page`);
  await turn(page, 'prev');
}

/** Toolbox height and select-before-move on a day page; everything here is undone before the next reload. */
async function designHandling(page, input, label, shot, touch) {
  await setDesign(page, true);
  await turnTo(page, (here) => here.some((p) => p.pageId), 'editable page');
  await page.waitForTimeout(RESCALE_WAIT_MS);
  let id = null;
  for (let turns = 0; turns <= LIMITS.maxTurns && !id; turns += 1) {
    id = await movableElement(page);
    if (!id && !(await turn(page, 'next'))) break;
  }
  assert.ok(id, `${label}: no uncovered item to drag`);
  const item = page.locator(`[data-element-id="${id}"]`).first();
  const idle = await sizes(page);
  await assertSizesInEveryTab(page, idle, `${label} nothing selected`);

  const keys = await pageKeys(page);
  const placed = await placeOnPage(item);
  const from = centre(await stableBox(item));
  // A finger selects by a tap only: its swipes turn the page.
  if (touch) await input.tap(from);
  else await input.drag(from, { x: from.x + ITEM_DRAG.x, y: from.y + ITEM_DRAG.y });
  const unmoved = movedOnPage(placed, await placeOnPage(item));
  assert.ok(Math.abs(unmoved.x) <= STILL_PX && Math.abs(unmoved.y) <= STILL_PX, `${label}: dragging an unselected item moved it by ${JSON.stringify(unmoved)}`);
  await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
  await assertNoTextSelection(page, `${label} unselected drag`);
  assertSameSizes(await sizes(page), idle, `${label} item selected`);
  await shot(`${label}-item-selected`);

  const start = centre(await stableBox(item));
  await input.drag(start, { x: start.x + ITEM_DRAG.x, y: start.y + ITEM_DRAG.y });
  const moved = movedOnPage(placed, await placeOnPage(item));
  assert.ok(Math.abs(moved.x - ITEM_DRAG.x) <= DRAG_TOLERANCE_PX && Math.abs(moved.y - ITEM_DRAG.y) <= DRAG_TOLERANCE_PX, `${label}: dragging a selected item moved it by ${JSON.stringify(moved)}, expected about ${JSON.stringify(ITEM_DRAG)}`);
  assert.equal(await pageKeys(page), keys, `${label}: dragging an item turned the page`);
  await assertNoTextSelection(page, `${label} selected drag`);
  await assertSizesInEveryTab(page, idle, `${label} item selected`);

  // With a selection a press on empty paper only lets go of it.
  const spot = await emptyPaperSpot(page);
  assert.ok(spot, `${label}: no empty paper`);
  if ((await page.getByTestId('item-tag').count()) > 0) {
    await input.drag(spot, { x: spot.x - SWIPE_PX, y: spot.y });
    await waitForTurnEnd(page);
    assert.equal(await pageKeys(page), keys, `${label}: a drag on empty paper with a selection turned the page`);
    await page.getByTestId('item-tag').waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  } else assert.fail(`${label}: the item lost its selection by itself`);
  if (!touch) await dragTurns(page, input, `${label} designing`);
}

const stickyNode = (page) => page.locator(`[data-marker-id="${STICKY.id}"]`);
const storedSticky = async (page) => (await bookDoc(page)).markers.find((m) => m.id === STICKY.id);

async function reopen(page, pageId) {
  await page.reload();
  await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
  await turnTo(page, (here) => here.some((p) => p.pageId === pageId), `page ${pageId}`);
  await page.waitForTimeout(RESCALE_WAIT_MS);
}

/** The closed cover shows what hangs over the edge of the inside pages, over the chapter tabs, and a press there opens that page. */
async function closedBookShowsOverhang(page, baseUrl, label, shot) {
  await openBook(page, baseUrl);
  await page.getByTestId('book-cover-face').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(RESCALE_WAIT_MS);
  for (const id of [PEEK_STICKY.id, PEEK_TAB_ID]) {
    const state = await page.locator(`[data-marker-id="${id}"]`).first().evaluate((el, marker) => {
      const r = el.getBoundingClientRect();
      const cover = document.querySelector('[data-testid="book-cover-face"]').getBoundingClientRect();
      const hit = document.elementFromPoint(Math.min(r.right, innerWidth) - 3, r.y + r.height / 2);
      return { visibility: getComputedStyle(el).visibility, past: r.right - cover.right, opens: hit?.closest('[data-marker-opens]')?.dataset.markerOpens === marker };
    }, id);
    assert.ok(state.visibility === 'visible' && state.past > 0 && state.opens, `${label}: ${id} does not stick out of the closed book as a shortcut: ${JSON.stringify(state)}`);
  }
  await shot(`${label}-closed-book`);
  await turn(page, 'next');
  await page.waitForTimeout(RESCALE_WAIT_MS);
  for (const id of [PEEK_STICKY.id, PEEK_TAB_ID]) assert.ok((await page.locator(`[data-marker-id="${id}"]`).count()) > 0, `${label}: ${id} is gone on the open book`);
}

async function stickyAndRibbon(page, baseUrl, input, label, shot, saves, touch) {
  // The spread the fixtures live on: two pages of one chapter on the desk, one page on the phone.
  await openBook(page, baseUrl);
  const spread = await turnTo(page, (here) => here.length === (touch ? 1 : 2) && here.every((p) => p.pageId && p.tripId === here[0].tripId), 'chapter spread');
  const [first] = spread;
  const landing = spread[spread.length - 1];
  const original = await bookDto(page);
  const doc = JSON.parse(original.documentJson);
  delete doc.ribbon;
  const peekTab = { id: PEEK_TAB_ID, kind: 'tab', anchor: { frontMatter: 'contents' }, edge: 'right', offset: 66, colour: 'navy', text: 'Peek' };
  doc.markers = [{ ...STICKY, x: touch ? 30 : SPINE_START_X, anchor: { chapterTripId: first.tripId, pageId: first.pageId } }, PEEK_STICKY, peekTab];
  assert.equal(await putBook(page, original.revision, JSON.stringify(doc)), 200, `${label}: the fixture book was refused`);
  await closedBookShowsOverhang(page, baseUrl, label, shot);
  await reopen(page, first.pageId);
  await setDesign(page, true);
  const idle = await sizes(page);

  if (!touch) {
    const leaf = await stableBox(page.locator('[data-marker-leaf]').filter({ has: stickyNode(page) }));
    const from = centre(await stableBox(stickyNode(page)));
    await input.tap(from);
    const at = centre(await stableBox(stickyNode(page)));
    await input.drag(at, { x: at.x + leaf.width * SPINE_DRAG_SHARE, y: at.y });
    await assertNoTextSelection(page, `${label} sticky drag`);
    await shot(`${label}-sticky-across-spine`);
    await settled(page, saves);
    const saved = await storedSticky(page);
    assert.equal(saved.anchor.pageId, landing.pageId, `${label}: the sticky across the spine is not saved on the other page`);
    assert.ok(saved.x < 0 && saved.x >= -saved.w * SPINE_OVERHANG - PERSIST_TOLERANCE_PCT, `${label}: the sticky does not reach back over the spine (x ${saved.x}, w ${saved.w})`);
    await reopen(page, landing.pageId);
    const box = await stableBox(stickyNode(page));
    const home = await stableBox(page.locator(`[data-testid="book-page"]:not([data-testid="book-parked"] *)[data-page-id="${landing.pageId}"]`));
    const x = ((box.x - home.x) / home.width) * 100;
    assert.ok(Math.abs(x - saved.x) <= PERSIST_TOLERANCE_PCT, `${label}: the sticky is at ${x.toFixed(1)} after a reload, saved ${saved.x}`);
    await setDesign(page, true);
  }

  // Header switch and design.
  await input.tap(centre(await stableBox(stickyNode(page))));
  // A second press on a selected sticky writes on it; one press must not.
  assert.equal(await page.getByTestId('marker-sticky-text').count(), 0, `${label}: the first press started writing`);
  await page.getByTestId('marker-header').waitFor({ timeout: LIMITS.waitMs });
  assertSameSizes(await sizes(page), idle, `${label} sticky selected`);
  await page.getByTestId('marker-header').click();
  await page.getByTestId(`marker-design-${DESIGN}`).click();
  await page.waitForTimeout(SETTLE_MS);
  await shot(`${label}-sticky-header-design`);
  await settled(page, saves);
  const styled = await storedSticky(page);
  assert.deepEqual({ header: styled.header, design: styled.design }, { header: true, design: DESIGN }, `${label}: header and design were not saved`);
  const home = styled.anchor.pageId;
  await reopen(page, home);
  const paper = stickyNode(page).getByTestId('sticky-paper');
  assert.equal(await paper.getAttribute('data-header'), 'true', `${label}: the header is gone after a reload`);
  assert.equal(await paper.getAttribute('data-sticky-design'), DESIGN, `${label}: the design is gone after a reload`);

  await ribbonOnToday(page, baseUrl, input, label, shot, saves, touch);
}

const todayTrip = (page) =>
  page.evaluate(async () => {
    const { trips, today } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    for (const trip of trips) {
      const day = (trip.days ?? []).find((candidate) => candidate.date === today);
      if (day && trip.activeChapter) return { tripId: trip.tripId, dayNumber: day.dayNumber };
    }
    return null;
  });

/** The ribbon's band lies on today's page only, its ends show everywhere; while designing it is selected, then dragged, and stays there. */
async function ribbonOnToday(page, baseUrl, input, label, shot, saves, touch) {
  const today = await todayTrip(page);
  assert.ok(today, `${label}: demo precondition: no chapter covers today`);
  await openBook(page, baseUrl, `/journal/${today.tripId}`);
  await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(RESCALE_WAIT_MS);
  assert.equal(await page.getByTestId('today-ribbon-label').count(), 0, `${label}: the ribbon's band is drawn on a page that is not today`);
  assert.equal(await page.getByTestId('today-ribbon').count(), 1, `${label}: the ribbon's tail does not show on another page`);
  let turns = 0;
  for (; turns < LIMITS.maxTurns && (await page.getByTestId('today-ribbon-label').count()) === 0; turns += 1) await turn(page, 'next');
  await page.waitForTimeout(RESCALE_WAIT_MS);
  assert.match((await page.getByTestId('today-ribbon-label').textContent()) ?? '', new RegExp(`Day ${today.dayNumber}\\b`), `${label}: the ribbon does not name today`);
  assert.equal(await page.locator('button[data-today-ribbon]').count(), 0, `${label}: the ribbon is a button in read mode`);
  const keys = await pageKeys(page);
  const todayPages = (await pagesInView(page)).map((p) => p.pageId).filter(Boolean);

  await setDesign(page, true);
  const handle = async () => {
    const box = await stableBox(page.locator('button[data-today-ribbon]'));
    return { x: box.x + box.width / 2, y: box.y + box.height * 0.45 };
  };
  /** The page under the ribbon: its id and the ribbon's place on it. */
  const place = async () => {
    const at = await handle();
    for (const node of await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').all()) {
      const box = await node.boundingBox();
      if (box && at.x >= box.x && at.x <= box.x + box.width) return { pageId: await node.getAttribute('data-page-id'), share: (at.x - box.x) / box.width };
    }
    return assert.fail(`${label}: the ribbon lies on no page`);
  };
  const rest = await place();
  assert.ok(todayPages.includes(rest.pageId), `${label}: the ribbon is not on a page on screen`);
  // Away from the nearer edge, so there is room to move.
  const dir = touch ? -1 : rest.share < 0.5 ? 1 : -1;
  let at = await handle();
  if (touch) {
    await input.drag(at, { x: at.x - page.viewportSize().width * PAST_HALF_TURN, y: at.y });
    await waitForTurnEnd(page);
    await page.waitForTimeout(RESCALE_WAIT_MS);
    assert.notEqual(await pageKeys(page), keys, `${label}: a swipe over the ribbon did not turn the page`);
    assert.ok(await turn(page, 'prev'), `${label}: could not turn back to today`);
    assert.equal(await page.locator('button[data-today-ribbon]').getAttribute('aria-pressed'), 'false', `${label}: a swipe selected the ribbon`);
    at = await handle();
    await input.tap(at);
  } else await input.drag(at, { x: at.x + dir * RIBBON_SHIFT_PX, y: at.y });
  assert.equal(await page.locator('button[data-today-ribbon]').getAttribute('aria-pressed'), 'true', `${label}: a press did not select the ribbon`);
  assert.ok(Math.abs((await place()).share - rest.share) < 0.005, `${label}: dragging an unselected ribbon moved it`);
  at = await handle();
  await input.drag(at, { x: at.x + dir * RIBBON_SHIFT_PX, y: at.y });
  assert.ok(Math.abs((await handle()).x - at.x) >= RIBBON_MIN_MOVE_PX, `${label}: the selected ribbon did not follow the drag`);
  assert.equal((await place()).pageId, rest.pageId, `${label}: the ribbon left today's page`);
  await assertNoTextSelection(page, `${label} ribbon drag`);

  // Far past the page it still stays on it.
  at = await handle();
  await input.drag(at, { x: dir > 0 ? page.viewportSize().width - 2 : 2, y: at.y });
  const moved = await place();
  assert.equal(moved.pageId, rest.pageId, `${label}: a long drag took the ribbon off today's page`);
  await shot(`${label}-ribbon-moved`);
  await settled(page, saves);
  assert.equal(typeof (await bookDoc(page)).ribbon?.x, 'number', `${label}: the ribbon position was not saved`);
  await page.reload();
  await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
  await openBook(page, baseUrl, `/journal/${today.tripId}`);
  for (turns = 0; turns < LIMITS.maxTurns && (await pageKeys(page)) !== keys; turns += 1) await turn(page, 'next');
  await setDesign(page, true);
  const after = await place();
  assert.ok(Math.abs(after.share - moved.share) * 100 <= PERSIST_TOLERANCE_PCT, `${label}: the ribbon is at ${(after.share * 100).toFixed(1)}% after a reload, was ${(moved.share * 100).toFixed(1)}%`);
  await setDesign(page, false);
}

async function run(page, baseUrl, shot, touch, cdp, label) {
  const input = pointer(page, touch, cdp);
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const original = await bookDto(page);
  const chapters = await rawChapters(page);
  const before = await bookState(page);

  let failure;
  try {
    await turnTo(page, (here) => here.length === (touch ? 1 : 2) && here.every((p) => p.pageId), 'open spread');
    await page.waitForTimeout(RESCALE_WAIT_MS);
    if (touch) await turningWithAFinger(page, input, label);
    else {
      await turningWithTheMouse(page, input, label);
      await chapterTabsKeepTheirSize(page, label);
    }
    await designHandling(page, input, label, shot, touch);
    await undoAll(page);
    await settled(page, saves);
    await assertBookRestored(page, before);
    await stickyAndRibbon(page, baseUrl, input, label, shot, saves, touch);
  } catch (error) {
    failure = error;
    await mkdir(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, `${label}-failure.png`) }).catch(() => {});
  }

  // The demo book and chapters go back exactly as the flow found them.
  await page.mouse.up().catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  await undoAll(page).catch(() => {});
  await settled(page, saves).catch(() => {});
  const current = await bookDto(page);
  const status = await putBook(page, current.revision, original.documentJson);
  if (status !== 200) failure ??= new Error(`${label}: the demo book could not be restored (${status})`);
  await writeChapters(page, chapters);
  await assertBookRestored(page, before);
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) return run(page, baseUrl, shot, false, null, 'desk');
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  const cdp = await context.newCDPSession(phone);
  await mkdir(SHOT_DIR, { recursive: true });
  try {
    await run(phone, baseUrl, (name) => phone.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) }), true, cdp, 'phone');
  } finally {
    await context.close();
  }
}
