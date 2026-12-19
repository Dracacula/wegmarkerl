import assert from 'node:assert/strict';
import { LIMITS, openBook, waitForTurnEnd } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const TOLERANCE_PX = 1;
const MARGIN_UNITS = 4;
const DESKTOP_MIN_WIDTH = 1024;
const COVER_MID_MS = 330;

const box = (page, id) => page.getByTestId(id).first().boundingBox();

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
}

function assertSameBox(a, b, label) {
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(Math.abs(a[key] - b[key]) <= TOLERANCE_PX, `${label}: ${key} differs, board ${a[key].toFixed(1)} vs case ${b[key].toFixed(1)}`);
  }
}

async function assertClosedSilhouette(page, label) {
  const [cover, shell] = [await box(page, 'book-cover'), await box(page, 'book-case')];
  assertSameBox(cover, shell, `${label}: closed front board and case`);
}

/** The page block sits 4 book units inside the case on all four sides while the book is open. */
async function assertOpenMargins(page, label) {
  const frame = await box(page, 'book-case');
  const pages = await page.locator('[data-testid="book-leaf-left"], [data-testid="book-leaf-right"]').evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }),
  );
  assert.ok(pages.length > 0, `${label}: no open leaf`);
  const scale = await page.getByTestId('book-frame').evaluate((el) => el.getBoundingClientRect().height / el.offsetHeight);
  const want = MARGIN_UNITS * scale;
  const left = Math.min(...pages.map((p) => p.left)) - frame.x;
  const right = frame.x + frame.width - Math.max(...pages.map((p) => p.right));
  const top = Math.min(...pages.map((p) => p.top)) - frame.y;
  const bottom = frame.y + frame.height - Math.max(...pages.map((p) => p.bottom));
  for (const [side, value] of Object.entries({ left, right, top, bottom })) {
    assert.ok(Math.abs(value - want) <= TOLERANCE_PX, `${label}: ${side} margin ${value.toFixed(1)} px, wanted ${want.toFixed(1)}`);
  }
}

export default async function ({ page, baseUrl, viewport, shot }) {
  const label = `${viewport.width}x${viewport.height}`;
  await openBook(page, baseUrl);
  await page.getByTestId('book-cover').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(400);

  await assertClosedSilhouette(page, label);
  await shot('closed');
  await setTheme(page, true);
  await assertClosedSilhouette(page, `${label} dark`);
  await shot('closed-dark');
  await setTheme(page, false);

  if (viewport.width >= DESKTOP_MIN_WIDTH) {
    await page.keyboard.press('ArrowRight');
    await page.getByTestId('book-board').waitFor({ timeout: LIMITS.waitMs });
    await page.waitForTimeout(COVER_MID_MS);
    await shot('half-open');
    await waitForTurnEnd(page);
  } else {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
  }
  await page.waitForTimeout(300);
  await assertOpenMargins(page, `${label} open`);
  await shot('open');
}
