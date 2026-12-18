import assert from 'node:assert/strict';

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
  return page.locator('[data-testid="book-page"]').evaluateAll((pages, layers) =>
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
