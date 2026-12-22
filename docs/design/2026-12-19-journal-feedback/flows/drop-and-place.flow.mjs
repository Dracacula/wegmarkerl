import assert from 'node:assert/strict';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, pageBoxes, settled, turn, undoAll, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const DRAG_STEPS = 14;
const STEP_MS = 16;
const SETTLE_MS = 300;
const RESCALE_WAIT_MS = 700;
const INSIDE_SLACK_PX = 1.5;
const PAST_GUTTER_PX = 8;
const OVERHANG_PX = 10;
const MIN_VISIBLE_FRACTION = 0.12;
const MAX_ELEMENT_SHARE = 0.7;
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const pause = (ms = STEP_MS) => new Promise((resolve) => setTimeout(resolve, ms));

const spreadNodes = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes, layers) =>
    nodes.filter((n) => !n.closest(layers)).map((n) => {
      const r = n.getBoundingClientRect();
      const elements = [...n.querySelectorAll('[data-element-id]')].map((e) => {
        const b = e.getBoundingClientRect();
        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        return { id: e.dataset.elementId, type: e.dataset.elementType, x: b.x, y: b.y, w: b.width, h: b.height, uncovered: hit?.closest('[data-element-id]')?.dataset.elementId === e.dataset.elementId };
      });
      return { key: n.dataset.pageKey, pageId: n.dataset.pageId ?? null, x: r.x, y: r.y, w: r.width, h: r.height, elements };
    }), TURN_LAYERS);

async function dragFromTo(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= DRAG_STEPS; i += 1) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / DRAG_STEPS, from.y + ((to.y - from.y) * i) / DRAG_STEPS);
    await pause();
  }
  await page.mouse.up();
  await page.waitForTimeout(SETTLE_MS);
}

/** Only a selected item moves: press it first, and wait past the double press. */
async function selectThenDrag(page, from, to) {
  await page.mouse.click(from.x, from.y);
  await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(RESCALE_WAIT_MS);
  await dragFromTo(page, from, to);
}

async function enterDesign(page) {
  if ((await page.getByTestId('design-toggle').getAttribute('aria-checked')) === 'true') return;
  await page.getByTestId('design-toggle').click();
  await page.waitForTimeout(SETTLE_MS);
}

async function findEditableSpread(page) {
  await enterDesign(page);
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const nodes = await spreadNodes(page);
    const candidate = nodes.length === 2 && nodes.every((n) => n.pageId) ? nodes[0].elements.filter((e) => e.uncovered && e.w < nodes[0].w * MAX_ELEMENT_SHARE) : [];
    if (candidate.length > 0) return nodes;
    if (!(await turn(page, 'next'))) break;
  }
  return null;
}

const savedElement = async (page, id) => {
  for (const chapter of await bookState(page)) {
    for (const p of chapter.pages) {
      const e = p.elements.find((el) => el[0] === id);
      if (e) return { pageId: p.id, x: e[1], y: e[2], w: e[3], h: e[4] };
    }
  }
  return null;
};

async function crossGutter(page, shot, saves) {
  const spread = await findEditableSpread(page);
  assert.ok(spread, 'no editable spread with a small uncovered item on its left page');
  const [left, right] = spread;
  const item = left.elements.filter((e) => e.uncovered && e.w < left.w * MAX_ELEMENT_SHARE).sort((a, b) => a.w - b.w)[0];
  const centre = { x: item.x + item.w / 2, y: item.y + item.h / 2 };
  const target = { x: right.x + item.w / 2 + PAST_GUTTER_PX, y: centre.y };
  await selectThenDrag(page, centre, target);
  const moved = await spreadNodes(page);
  const [, rightNow] = moved;
  const landed = rightNow.elements.find((e) => e.id === item.id);
  assert.ok(landed, `the item whose centre crossed the gutter is not on the right page ${JSON.stringify({ item, target, right: [right.x, right.w], leftNow: moved[0].elements.map((e) => [e.id.slice(0, 4), e.type, Math.round(e.x), Math.round(e.w)]), rightIds: rightNow.elements.length })}`);
  assert.ok(!moved[0].elements.some((e) => e.id === item.id), 'the item is still on the left page');
  assert.ok(landed.x >= rightNow.x - INSIDE_SLACK_PX && landed.x + landed.w <= rightNow.x + rightNow.w + INSIDE_SLACK_PX, 'the item is not inside its new page horizontally');
  assert.ok(landed.y >= rightNow.y - INSIDE_SLACK_PX && landed.y + landed.h <= rightNow.y + rightNow.h + INSIDE_SLACK_PX, 'the item is not inside its new page vertically');
  await shot('gutter-drop-reparented');

  await settled(page, saves);
  await page.reload();
  await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
  const saved = await savedElement(page, item.id);
  assert.equal(saved?.pageId, rightNow.pageId, 'the new page did not persist after a reload');
  assert.ok(saved.x >= 0 && saved.x + saved.w <= 100, `stored box is out of bounds: ${JSON.stringify(saved)}`);
  return { id: item.id };
}

async function overhangStays(page, shot, saves) {
  const spread = await findEditableSpread(page);
  assert.ok(spread, 'no editable spread to test the clamp on');
  const [left] = spread;
  const item = left.elements.filter((e) => e.uncovered && e.w < left.w * MAX_ELEMENT_SHARE).sort((a, b) => a.w - b.w)[0];
  const centre = { x: item.x + item.w / 2, y: item.y + item.h / 2 };
  const target = { x: left.x + left.w - OVERHANG_PX, y: centre.y };
  await selectThenDrag(page, centre, target);
  const after = await spreadNodes(page);
  const stayed = after[0].elements.find((e) => e.id === item.id);
  assert.ok(stayed, 'an item whose centre stays on its page changed page');
  await shot('gutter-overhang-clamped');
  await settled(page, saves);
  const saved = await savedElement(page, item.id);
  assert.equal(saved.pageId, after[0].pageId, 'the clamped item is stored on another page');
  assert.ok(saved.x + saved.w * MIN_VISIBLE_FRACTION <= 100 + 1e-6, `the stored box leaves less than ${MIN_VISIBLE_FRACTION * 100} % on the page: ${JSON.stringify(saved)}`);
  assert.ok(saved.x + saved.w / 2 < 100, 'the stored centre left its page');
}

async function ringsUnclipped(page, shot) {
  await page.getByTestId('design-toggle').getAttribute('aria-checked').then(async (on) => on === 'true' && (await page.getByTestId('read-toggle').click()));
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const found = await page.evaluate((layers) => {
      for (const root of document.querySelectorAll('[data-testid^="book-stops-"]')) {
        if (root.closest(layers)) continue;
        const marker = root.querySelector('ol li > span');
        if (!marker) continue;
        const spread = /(-?[\d.]+)px\s*$/.exec(getComputedStyle(marker).boxShadow)?.[1];
        return { root: root.getBoundingClientRect().left, marker: marker.getBoundingClientRect().left, spread: Number(spread ?? 0) };
      }
      return null;
    }, TURN_LAYERS);
    if (found) {
      assert.ok(found.marker - found.spread >= found.root - 0.5, `the marker ring starts ${(found.root - (found.marker - found.spread)).toFixed(1)} px left of the stops element`);
      await shot('stop-rings');
      return;
    }
    if (!(await turn(page, 'next'))) break;
  }
  assert.fail('no stops element with a stop marker in the book');
}

async function desktop(page, shot, saves) {
  await pageBoxes(page);
  await crossGutter(page, shot, saves);
  await overhangStays(page, shot, saves);
  await ringsUnclipped(page, shot);
}

const NOTE_BAND_PCT = 24;
const BAND_FROM_PCT = 8;
const BAND_TO_PCT = 94;

/** A page with room for the tray's note: a horizontal band no element touches. */
function hasFreeBand(node) {
  const spans = node.elements.map((e) => [((e.y - node.y) / node.h) * 100, ((e.y + e.h - node.y) / node.h) * 100]).sort((a, b) => a[0] - b[0]);
  let cursor = BAND_FROM_PCT;
  for (const [top, bottom] of spans) {
    if (top - cursor >= NOTE_BAND_PCT) return true;
    cursor = Math.max(cursor, bottom);
  }
  return BAND_TO_PCT - cursor >= NOTE_BAND_PCT;
}

async function trayAdd(page, shot) {
  let target = null;
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const [only] = await spreadNodes(page);
    if (only?.pageId && only.elements.length > 0 && hasFreeBand(only)) {
      target = only;
      break;
    }
    if (!(await turn(page, 'next'))) break;
  }
  assert.ok(target, 'no editable page with elements and room for a note on the phone');
  await enterDesign(page);
  await page.getByTestId('tray-tab-memories').click();
  const before = new Set(target.elements.map((e) => e.id));
  await page.getByTestId('tray-item-note').click();
  await page.waitForTimeout(SETTLE_MS);
  const [now] = await spreadNodes(page);
  const added = now.elements.find((e) => !before.has(e.id));
  assert.ok(added, 'tapping Note did not add an element to the page');
  for (const other of now.elements.filter((e) => e.id !== added.id)) {
    const overlaps = added.x < other.x + other.w - 1 && added.x + added.w > other.x + 1 && added.y < other.y + other.h - 1 && added.y + added.h > other.y + 1;
    assert.ok(!overlaps, `the new note overlaps the ${other.type} element ${other.id}`);
  }
  assert.ok(added.x >= now.x - 1 && added.x + added.w <= now.x + now.w + 1, 'the new note sticks out of the page');
  await shot('tray-note-free-paper');
}

async function run(page, shot, saves, phone) {
  if (phone) await trayAdd(page, shot);
  else await desktop(page, shot, saves);
}

const rawChapters = (page) =>
  page.evaluate(async () => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    return trips.filter((t) => t.activeChapter).map((t) => ({ tripId: t.tripId, chapterId: t.activeChapter.id, revision: t.activeChapter.revision, documentJson: t.activeChapter.documentJson }));
  });

/** A reload drops the undo history, so a persisted change goes back by writing the chapter as it was found. */
async function writeBack(page, before) {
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

async function withRestore(page, shot, phone) {
  const saves = watchSaves(page);
  const before = await bookState(page);
  const raw = await rawChapters(page);
  let failure = null;
  try {
    await run(page, shot, saves, phone);
  } catch (error) {
    failure = error;
  } finally {
    await page.mouse.up().catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    if ((await page.getByTestId('design-toggle').count()) && (await page.getByTestId('design-toggle').getAttribute('aria-checked')) !== 'true') await page.getByTestId('design-toggle').click().catch(() => {});
    await undoAll(page);
    await settled(page, saves);
    await writeBack(page, raw);
  }
  await assertBookRestored(page, before);
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await openBook(page, baseUrl);
    await withRestore(page, shot, false);
    return;
  }
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  try {
    await openBook(phone, baseUrl);
    await withRestore(phone, shot, true);
  } finally {
    await context.close();
  }
}
