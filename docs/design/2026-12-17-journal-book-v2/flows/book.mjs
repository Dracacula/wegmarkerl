import assert from 'node:assert/strict';
import { clearHeaderBand } from './headerBand.mjs';

export const JOURNAL_ROUTE = '/journal';
export const DESKTOP_SIZE = Object.freeze({ width: 1280, height: 800 });
export const MOBILE_SIZE = Object.freeze({ width: 390, height: 844 });
export const PAGE_RATIO = 492 / 664;
export const LIMITS = Object.freeze({
  ratioTolerance: 0.01,
  relativeTolerance: 0.01,
  settleMs: 400,
  waitMs: 15000,
  maxTurns: 60,
  overlayMs: 450,
});
export const BOOK_FONT_FAMILIES = Object.freeze([
  'Fraunces Variable',
  'Plus Jakarta Sans Variable',
  'Instrument Sans Variable',
  'Kalam',
  'Barlow Semi Condensed',
]);

export const testId = (page, id) => page.getByTestId(id).first();

export async function openBook(page, baseUrl, route = JOURNAL_ROUTE) {
  await page.goto(`${baseUrl}${route}`);
  await testId(page, 'book').waitFor({ timeout: LIMITS.waitMs });
}

const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

export async function waitForTurnEnd(page) {
  await page.waitForFunction((layers) => !document.querySelector(layers), TURN_LAYERS, { timeout: LIMITS.waitMs });
}

/** Every visible page with its box and, per element, its box relative to the page. */
export async function pageBoxes(page) {
  return page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((pages, layers) =>
    pages.filter((node) => !node.closest(layers)).map((node) => {
      const rect = node.getBoundingClientRect();
      const elements = [...node.querySelectorAll('[data-element-id]')].map((el) => {
        const box = el.getBoundingClientRect();
        return {
          id: el.dataset.elementId,
          type: el.dataset.elementType,
          relative: {
            left: (box.left - rect.left) / rect.width,
            top: (box.top - rect.top) / rect.height,
            width: box.width / rect.width,
            height: box.height / rect.height,
          },
        };
      });
      return {
        key: node.dataset.pageKey,
        upcoming: node.dataset.upcoming === 'true',
        width: rect.width,
        height: rect.height,
        elements,
      };
    }),
  TURN_LAYERS);
}

const keysOf = (boxes) => boxes.map((box) => box.key).join('|');

export async function turn(page, direction) {
  const before = keysOf(await pageBoxes(page));
  await page.keyboard.press(direction === 'next' ? 'ArrowRight' : 'ArrowLeft');
  await waitForTurnEnd(page);
  const deadline = Date.now() + LIMITS.waitMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(LIMITS.settleMs / 4);
    const now = await pageBoxes(page);
    if (keysOf(now) !== before) return now;
  }
  return null;
}

export async function turnUntil(page, predicate, direction = 'next') {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const boxes = await pageBoxes(page);
    const found = predicate(boxes);
    if (found) return { boxes, found };
    if (!(await turn(page, direction))) return null;
  }
  return null;
}

export function assertPageRatio(box, label) {
  const ratio = box.width / box.height;
  assert.ok(Math.abs(ratio - PAGE_RATIO) <= LIMITS.ratioTolerance, `${label}: page ratio ${ratio.toFixed(4)} is not ${PAGE_RATIO.toFixed(4)} ± ${LIMITS.ratioTolerance}`);
}

export function assertSameRelativeBox(a, b, label) {
  for (const side of ['left', 'top', 'width', 'height']) {
    const drift = Math.abs(a.relative[side] - b.relative[side]);
    assert.ok(drift <= LIMITS.relativeTolerance, `${label}: element ${a.id} ${side} drifts by ${(drift * 100).toFixed(2)} % of the page`);
  }
}

export async function assertBookFontsLoaded(page) {
  const loaded = await page.evaluate(async (families) => {
    const result = {};
    for (const family of families) {
      const faces = await document.fonts.load(`16px "${family}"`);
      result[family] = faces.filter((face) => face.status === 'loaded').length;
    }
    return result;
  }, BOOK_FONT_FAMILIES);
  for (const family of BOOK_FONT_FAMILIES) assert.ok(loaded[family] > 0, `font "${family}" did not load from the self-hosted files`);
}

export function watchCspViolations(page) {
  const violations = [];
  page.on('console', (message) => {
    if (/content security policy|refused to (load|apply|connect)/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}

const SAVE_DEBOUNCE_MS = 1200;
const SAVE_WAIT_MS = 15000;

/** The demo book must end exactly as a flow found it: these read it back from the API and wait for the autosave. Pages are compared as the app normalizes them (see headerBand.mjs). */
export const bookState = async (page) => {
  const { trips, today } = await page.evaluate(async () => (await fetch('/api/atlas/journal', { credentials: 'include' })).json());
  return trips
    .filter((trip) => trip.activeChapter)
    .map((trip) => {
      const dates = new Map((trip.days ?? []).map((day) => [day.dayId, day.date]));
      return {
        tripId: trip.tripId,
        pages: JSON.parse(trip.activeChapter.documentJson).pages.map((raw) => {
          const date = dates.get(raw.dayId ?? '') ?? null;
          const p = clearHeaderBand(raw, raw.kind === 'day' && (date === null || date > today));
          return {
            id: p.id,
            arrangedBy: p.arrangedBy,
            elements: p.elements.map((e) => [e.id, e.x, e.y, e.w, e.h, e.rotation, e.zIndex, e.slotId ?? null]),
          };
        }),
      };
    });
};

/** Names the first chapter, page and element where two book states part, so a failed restore says what moved. */
export function bookStateDiff(actual, expected) {
  const key = (state) => new Map(state.map((chapter) => [chapter.tripId, chapter]));
  const was = key(expected);
  const now = key(actual);
  for (const [tripId, chapter] of was) {
    const after = now.get(tripId);
    if (!after) return `chapter ${tripId} is gone`;
    const pagesNow = new Map(after.pages.map((p) => [p.id, p]));
    if (after.pages.map((p) => p.id).join() !== chapter.pages.map((p) => p.id).join()) return `chapter ${tripId}: pages ${chapter.pages.map((p) => p.id).join(',')} became ${after.pages.map((p) => p.id).join(',')}`;
    for (const p of chapter.pages) {
      const q = pagesNow.get(p.id);
      if (q.arrangedBy !== p.arrangedBy) return `chapter ${tripId} page ${p.id}: arrangedBy ${p.arrangedBy} became ${q.arrangedBy}`;
      const elNow = new Map(q.elements.map((e) => [e[0], e]));
      for (const e of p.elements) {
        const f = elNow.get(e[0]);
        if (JSON.stringify(f) !== JSON.stringify(e)) return `chapter ${tripId} page ${p.id}: element ${JSON.stringify(e)} became ${JSON.stringify(f ?? null)}`;
      }
      if (q.elements.length !== p.elements.length) return `chapter ${tripId} page ${p.id}: ${p.elements.length} elements became ${q.elements.length}`;
    }
  }
  return now.size !== was.size ? `${was.size} chapters became ${now.size}` : null;
}

export async function assertBookRestored(page, before) {
  const diff = bookStateDiff(await bookState(page), before);
  assert.equal(diff, null, `the flow did not leave the demo book as it found it: ${diff}`);
}

/** Counts autosave PUTs still in flight, so the flow can tell when the book has been written back. */
export function watchSaves(page) {
  const state = { inFlight: 0 };
  page.on('request', (r) => r.method() === 'PUT' && r.url().includes('/api/') && (state.inFlight += 1));
  page.on('requestfinished', (r) => r.method() === 'PUT' && r.url().includes('/api/') && (state.inFlight -= 1));
  page.on('requestfailed', (r) => r.method() === 'PUT' && r.url().includes('/api/') && (state.inFlight -= 1));
  return state;
}

export async function undoAll(page) {
  const undo = page.getByTestId('design-undo');
  for (let i = 0; i < 12 && (await undo.count()) > 0 && !(await undo.isDisabled()); i += 1) await undo.click();
}

const STABLE_FRAMES = 12;
const STABLE_WAIT_MS = 5000;

/** An element's place on its page as a share of the page; the book rescales with the tray, so screen positions before and after a selection do not compare. */
export async function placeOnPage(locator) {
  await stableBox(locator);
  return locator.evaluate((el) => {
    const paper = el.closest('[data-testid="book-page"]:not([data-testid="book-parked"] *)').getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: (r.x - paper.x) / paper.width, y: (r.y - paper.y) / paper.height, pageW: paper.width, pageH: paper.height };
  });
}

export const movedOnPage = (from, to) => ({ x: (to.x - from.x) * from.pageW, y: (to.y - from.y) * from.pageH });

/** The box of an element once the layout around it has stopped moving, e.g. after the book rescales for the design chrome. */
export async function stableBox(locator) {
  const handle = await locator.elementHandle();
  const box = await handle.evaluate(
    (el, { frames, waitMs }) =>
      new Promise((resolve, reject) => {
        const deadline = performance.now() + waitMs;
        let last = null;
        let still = 0;
        const tick = () => {
          const r = el.getBoundingClientRect();
          const now = [r.x, r.y, r.width, r.height];
          still = last && now.every((v, i) => Math.abs(v - last[i]) < 0.01) ? still + 1 : 0;
          last = now;
          if (still >= frames) return resolve({ x: r.x, y: r.y, width: r.width, height: r.height });
          if (performance.now() > deadline) return reject(new Error('the element never stopped moving'));
          requestAnimationFrame(tick);
        };
        tick();
      }),
    { frames: STABLE_FRAMES, waitMs: STABLE_WAIT_MS },
  );
  await handle.dispose();
  return box;
}

export async function settled(page, saves) {
  await page.waitForTimeout(SAVE_DEBOUNCE_MS);
  const deadline = Date.now() + SAVE_WAIT_MS;
  while (saves.inFlight > 0 && Date.now() < deadline) await page.waitForTimeout(100);
  assert.equal(saves.inFlight, 0, 'autosave did not finish');
}

/** A popover, menu or dialog is only fit to photograph once its open animation has run and nothing shows through it. */
export async function assertOpaque(page, locator, label) {
  await page.waitForTimeout(LIMITS.overlayMs);
  const paint = await locator.evaluate((el) => {
    let opacity = 1;
    for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    return { opacity, background: getComputedStyle(el).backgroundColor };
  });
  const alpha = /\/\s*([\d.]+)\s*\)|rgba\([^)]*,\s*([\d.]+)\)/.exec(paint.background);
  assert.equal(paint.opacity, 1, `${label} is still fading (${paint.opacity})`);
  assert.ok(!alpha || Number(alpha[1] ?? alpha[2]) === 1, `${label} is see-through: ${paint.background}`);
  assert.ok(paint.background !== 'rgba(0, 0, 0, 0)' && paint.background !== 'transparent', `${label} has no background`);
}
