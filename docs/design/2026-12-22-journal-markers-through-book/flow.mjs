import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, settled, waitForTurnEnd, watchSaves } from '../2026-12-17-journal-book-v2/flows/book.mjs';

/** Markers through the book (approved 2026-12-22): one node per marker, overhangs on every page and the closed cover open their page, the today ribbon is a shortcut and takes a colour. */
const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 250;
/** A page turn runs about 0.7 s: this lands in its middle. */
const MID_TURN_MS = 330;
const STILL_PX = 0.5;
const MIN_PRESS_PX = 24;
const TURNS = 8;
const EDGE_REACH_PX = 1;
const SHOT_DIR = process.env.THROUGH_BOOK_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-markers-through-book');

const bookDto = (page) => page.evaluate(async () => (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json());
const putBook = (page, expectedRevision, documentJson) =>
  page.evaluate(
    async (body) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      return (await fetch('/api/atlas/journal/book', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken }, body: JSON.stringify(body) })).status;
    },
    { expectedRevision, documentJson },
  );

/** The first pages of the first chapter that has four: a chapter opens on a left page, so even pages are left ones. */
async function fixtures(page) {
  const { tripId, pages } = await page.evaluate(async () => {
    const { trips } = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    for (const trip of trips) {
      const list = trip.activeChapter ? JSON.parse(trip.activeChapter.documentJson).pages : [];
      if (list.length >= 4) return { tripId: trip.tripId, pages: list.slice(0, 4).map((p) => p.id) };
    }
    return { pages: [] };
  });
  assert.ok(tripId, 'demo precondition: no chapter with four pages');
  const anchor = (i) => ({ chapterTripId: tripId, pageId: pages[i] });
  const outer = (i) => (i % 2 === 0 ? -9 : 85);
  const note = (i, y, tint, design, text) => ({ id: `flow-note-${i}`, kind: 'sticky', anchor: anchor(i), x: outer(i), y, w: 24, rotation: 3, tint, design, text });
  return {
    pages,
    markers: [
      note(0, 62, 'rose', 'folded', 'Ferry at 09:40'),
      note(1, 70, 'sage', 'pinned', 'Table by the window'),
      note(2, 40, 'butter', 'taped', 'Adapter'),
      { ...note(3, 88, 'sky', 'torn', 'Train 8:12'), x: 30 },
      { id: 'flow-ribbon-1', kind: 'ribbon', anchor: anchor(1), edge: 'top', offset: 30, colour: 'oxblood' },
      { id: 'flow-ribbon-3', kind: 'ribbon', anchor: anchor(3), edge: 'top', offset: 72, colour: 'navy' },
      { id: 'flow-tab-3', kind: 'tab', anchor: anchor(3), edge: 'right', offset: 96, colour: 'charcoal', text: 'Food' },
    ],
  };
}

/** Chapter tabs start exactly where the paper ends, or the board of the closed book, like the notes that lie over them. */
async function assertTabsStartAtTheEdge(page, label) {
  const wrong = await page.evaluate((reach) => {
    const TAB = '[data-testid="chapter-tab"], [data-testid="contents-tab"], [data-testid="chapter-flag"]';
    const closed = document.querySelector('[data-testid="book-leaf-right"] [data-testid="book-page"]') === null;
    const edge = document.querySelector(closed ? '[data-testid="book-case"]' : '[data-testid="book-leaf-right"]').getBoundingClientRect().right;
    const tabs = [...document.querySelectorAll(TAB)];
    if (tabs.length === 0) return ['no tabs'];
    return tabs.flatMap((tab, i) => {
      const { top, height } = tab.getBoundingClientRect();
      const at = (x) => document.elementFromPoint(x, top + height / 2);
      const inside = at(edge - reach)?.closest(TAB) ? [`tab ${i} lies on the ${closed ? 'cover' : 'page'}`] : [];
      const outside = at(edge + reach)?.closest(`${TAB}, [data-testid="marker-press"], [data-testid="marker-layer"]`) ? [] : [`a gap before tab ${i}`];
      return [...inside, ...outside];
    });
  }, EDGE_REACH_PX);
  assert.deepEqual(wrong, [], label);
}

const position = (page) => page.getByTestId('book-position').textContent();
const openPages = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="book-leaf-left"] [data-page-id], [data-testid="book-leaf-right"] [data-page-id]')].map((n) => n.getAttribute('data-page-id')));

/** Marks every marker node, so a node made anew is told from one that was kept. */
const tagNodes = (page) =>
  page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[data-marker-slot="from"] > div > div')];
    nodes.forEach((n) => (n.__kept = true));
    return nodes.length;
  });
const keptNodes = (page) => page.evaluate(() => [...document.querySelectorAll('[data-marker-slot="from"] > div > div')].filter((n) => n.__kept).length);
const restingBoxes = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-marker-slot="from"]')]
        .filter((slot) => !slot.parentElement.querySelector('[data-marker-slot="to"]'))
        .map((slot) => slot.querySelector('[data-marker-id]'))
        .filter(Boolean)
        .map((n) => [n.dataset.markerId, n.getBoundingClientRect().toJSON()]),
    ),
  );

async function press(page, selector, touch) {
  const target = page.locator(selector).last();
  const box = await target.boundingBox();
  assert.ok(box, `${selector} is not on screen`);
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const hit = await page.evaluate(([x, y, sel]) => !!document.elementFromPoint(x, y)?.closest(sel), [at.x, at.y, selector]);
  assert.ok(hit, `${selector} is covered at its middle`);
  if (touch) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await waitForTurnEnd(page);
  await page.waitForTimeout(SETTLE_MS);
  return box;
}

async function run(page, baseUrl, shot, touch, label) {
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const original = await bookDto(page);
  const { pages, markers } = await fixtures(page);
  const doc = { ...JSON.parse(original.documentJson), markers };
  delete doc.ribbon;
  assert.equal(await putBook(page, original.revision, JSON.stringify(doc)), 200, `${label}: the fixture book was refused`);

  let failure;
  try {
    await page.reload();
    await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
    // The closed book: from wherever it opened, turn back to the cover.
    for (let i = 0; i < LIMITS.maxTurns && !(await page.locator('[data-testid="book-turn-prev"]').count() === 0); i += 1) {
      await page.keyboard.press('ArrowLeft');
      await waitForTurnEnd(page);
    }
    await page.waitForTimeout(SETTLE_MS);
    await assertTabsStartAtTheEdge(page, `${label}: closed book`);
    await shot(`${label}-closed`);
    const total = await tagNodes(page);
    assert.ok(total >= markers.length, `${label}: only ${total} of ${markers.length} markers are on the closed book`);
    assert.equal(await page.locator('[data-testid="today-ribbon"]').count(), 1, `${label}: no today ribbon on the closed book`);

    // From the closed cover straight to a marked page.
    await press(page, '[data-marker-opens="flow-ribbon-3"][data-edge="bottom"]', touch);
    assert.ok((await openPages(page)).includes(pages[3]), `${label}: the ribbon did not open its page`);
    assert.equal(await keptNodes(page), total, `${label}: opening the book made markers anew`);
    await shot(`${label}-opened-at-ribbon`);

    // Turn back and forth: the same nodes, and only the turned sheet's markers move.
    for (let i = 0; i < TURNS; i += 1) {
      const still = await restingBoxes(page);
      await page.keyboard.press(i % 4 < 2 ? 'ArrowLeft' : 'ArrowRight');
      await page.waitForTimeout(MID_TURN_MS);
      const during = await restingBoxes(page);
      if (i < 4) await shot(`${label}-midturn-${i}`);
      for (const [id, box] of Object.entries(during)) {
        assert.ok(Math.abs(box.x - still[id].x) <= STILL_PX && Math.abs(box.y - still[id].y) <= STILL_PX, `${label}: ${id} moved although its sheet did not turn`);
      }
      await waitForTurnEnd(page);
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await keptNodes(page), total, `${label}: turn ${i} made markers anew`);
      await assertTabsStartAtTheEdge(page, `${label}: after turn ${i}`);
      if (i < 4) await shot(`${label}-after-turn-${i}`);
    }

    // Every overhang is large enough and on the screen.
    const presses = await page.evaluate(() => [...document.querySelectorAll('[data-testid="marker-press"], [data-testid="today-ribbon"]')].map((n) => ({ id: n.dataset.markerOpens ?? 'today', edge: n.dataset.edge, ...n.getBoundingClientRect().toJSON() })));
    for (const box of presses) assert.ok(Math.min(box.width, box.height) >= MIN_PRESS_PX - 1, `${label}: ${box.id} (${box.edge}) takes a press on only ${box.width.toFixed(0)}x${box.height.toFixed(0)}`);

    // The today ribbon: a shortcut from another page, in Read and in Design.
    await press(page, '[data-testid="today-ribbon"]', touch);
    assert.match((await page.getByTestId('today-ribbon-label').textContent()) ?? '', /^Today: Day \d+$/, `${label}: the shortcut did not open today`);
    await shot(`${label}-today`);
    const today = await position(page);
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.getByTestId('design-toggle').click();
    await page.waitForTimeout(SETTLE_MS * 3);
    await press(page, '[data-testid="today-ribbon"]', touch);
    assert.equal(await position(page), today, `${label}: the shortcut does not work while designing`);

    // On its page it is selected and takes a colour.
    await page.locator('button[data-today-ribbon]').click({ position: { x: 20, y: 200 } });
    await page.getByTestId('marker-colour-forest').click();
    await page.waitForTimeout(SETTLE_MS);
    await shot(`${label}-today-colour`);
    await settled(page, saves);
    assert.equal(JSON.parse((await bookDto(page)).documentJson).ribbon?.colour, 'forest', `${label}: the ribbon colour was not saved`);
    assert.equal(await keptNodes(page), total, `${label}: designing made markers anew`);
  } catch (error) {
    failure = error;
    await mkdir(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, `${label}-failure.png`) }).catch(() => {});
  }

  await settled(page, saves).catch(() => {});
  const current = await bookDto(page);
  const restored = await putBook(page, current.revision, original.documentJson);
  if (restored !== 200) failure ??= new Error(`${label}: the demo book could not be restored (${restored})`);
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) return run(page, baseUrl, shot, false, 'desk');
  const context = await page.context().browser().newContext({ storageState: await page.context().storageState(), viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  await mkdir(SHOT_DIR, { recursive: true });
  try {
    const phone = await context.newPage();
    await run(phone, baseUrl, (name) => phone.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) }), true, 'phone');
  } finally {
    await context.close();
  }
}
