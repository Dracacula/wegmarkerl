import assert from 'node:assert/strict';
import { LIMITS, openBook, pageBoxes, waitForTurnEnd } from './book.mjs';

const DRAG_STEPS = 14;
const FOLLOW_SETTLE_MS = 350;
const COVER_MID_MS = 330;

const alphaOf = (color) => {
  const channels = color.match(/[\d.]+/g)?.map(Number) ?? [];
  return channels.length === 4 ? channels[3] : 1;
};

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

/** Holds the page at half way and checks that every layer of the leaf is opaque paper. */
async function holdMidTurn(page, shot, label) {
  const mode = await page.locator('[data-testid="book"]').getAttribute('data-book-mode');
  const pages = await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes) =>
    nodes
      .filter((node) => !node.closest('[data-testid="book-turn"]'))
      .map((node) => {
        const r = node.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      }),
  );
  const right = pages.at(-1);
  // A mouse turns a page by its bottom outer curl only.
  const curl = await page.getByTestId('book-turn-next').boundingBox();
  const startX = curl.x + curl.width / 2;
  const y = curl.y + curl.height / 2;
  const endX = right.left;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  for (let step = 1; step <= DRAG_STEPS; step += 1) {
    await page.mouse.move(startX + ((endX - startX) * step) / DRAG_STEPS, y);
  }
  await page.waitForTimeout(FOLLOW_SETTLE_MS);
  await page.getByTestId('turn-back').waitFor({ timeout: LIMITS.waitMs });
  await shot(`mid-turn-${label}`);

  const layers = await page.evaluate(() => {
    // The paper of a moving side is its first child: it has to fill that side and be opaque.
    const paint = (id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return null;
      const paper = id === 'turn-under' ? el : el.firstElementChild;
      const fills = paper.offsetLeft === 0 && paper.offsetTop === 0 && paper.offsetWidth === el.offsetWidth && paper.offsetHeight === el.offsetHeight;
      return fills ? getComputedStyle(paper).backgroundColor : 'rgba(0, 0, 0, 0)';
    };
    const back = document.querySelector('[data-testid="turn-back"]');
    return {
      back: paint('turn-back'),
      front: paint('turn-front'),
      under: paint('turn-under'),
      backHoldsPage: Boolean(back?.querySelector('[data-testid="book-page"]:not([data-testid="book-parked"] *)')),
    };
  });
  assert.equal(alphaOf(layers.back), 1, `${label}: the back face is see-through (${layers.back})`);
  assert.equal(alphaOf(layers.front), 1, `${label}: the front face is see-through (${layers.front})`);
  if (layers.under !== null) assert.equal(alphaOf(layers.under), 1, `${label}: the page beneath is see-through (${layers.under})`);
  assert.equal(layers.backHoldsPage, mode === 'spread', `${label}: the back face must hold the next page on a spread and plain paper on a phone`);

  await page.mouse.up();
  await waitForTurnEnd(page);
}

export default async function ({ page, baseUrl, shot }) {
  await openBook(page, baseUrl);
  await page.keyboard.press('ArrowRight');
  await page.getByTestId('book-board').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(COVER_MID_MS);
  await shot('mid-cover-turn');
  await waitForTurnEnd(page);
  await page.keyboard.press('ArrowRight');
  await waitForTurnEnd(page);
  assert.ok((await pageBoxes(page)).length > 0, 'no page is shown after opening the book');

  await setTheme(page, false);
  await holdMidTurn(page, shot, 'light');
  await setTheme(page, true);
  await holdMidTurn(page, shot, 'dark');
  await setTheme(page, false);
}
