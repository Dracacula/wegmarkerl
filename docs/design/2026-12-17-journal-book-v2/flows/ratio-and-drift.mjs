import assert from 'node:assert/strict';
import {
  assertBookFontsLoaded,
  assertPageRatio,
  assertSameRelativeBox,
  DESKTOP_SIZE,
  LIMITS,
  MOBILE_SIZE,
  openBook,
  pageBoxes,
  turnUntil,
  watchCspViolations,
} from './book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const withElements = (boxes) => boxes.find((box) => box.elements.length > 0);

async function showUpcomingDay(page, shot) {
  const tabs = page.getByTestId('chapter-tab');
  for (let index = (await tabs.count()) - 1; index >= 0; index -= 1) {
    await tabs.nth(index).click();
    const hit = await turnUntil(page, (boxes) => boxes.find((box) => box.upcoming));
    if (hit) {
      await shot('upcoming-day');
      return true;
    }
  }
  return false;
}

// One pass resizes the window itself, so the mobile pass of the runner has nothing left to add.
export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width < DESKTOP_MIN_WIDTH) return;
  const violations = watchCspViolations(page);

  await openBook(page, baseUrl);
  await shot('closed-book');
  const hit = await turnUntil(page, withElements);
  assert.ok(hit, 'no page with elements found; seed journal content first');
  for (const box of hit.boxes) assertPageRatio(box, 'desktop');
  assert.equal(hit.boxes.length, 2, 'desktop shows one spread');
  const wanted = hit.found.key;
  await shot('desktop-spread');
  await assertBookFontsLoaded(page);
  await page.evaluate(() => {
    document.documentElement.classList.add('dark');
    document.documentElement.dataset.theme = 'dark';
  });
  await shot('desktop-spread-dark');
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.theme;
  });

  await page.setViewportSize(MOBILE_SIZE);
  await page.waitForTimeout(LIMITS.settleMs);
  const isWanted = (boxes) => boxes.find((box) => box.key === wanted);
  const mobile = (await turnUntil(page, isWanted, 'next')) ?? (await turnUntil(page, isWanted, 'prev'));
  assert.ok(mobile, `page ${wanted} is not reachable on a phone`);
  assert.equal(mobile.boxes.length, 1, 'phone shows one page');
  assertPageRatio(mobile.found, 'phone');
  for (const element of hit.found.elements) {
    const other = mobile.found.elements.find((candidate) => candidate.id === element.id);
    assert.ok(other, `element ${element.id} missing on the phone`);
    assertSameRelativeBox(element, other, 'desktop → phone');
  }
  const stage = await pageBoxes(page);
  assert.equal(stage.length, 1);
  await shot('phone-page');

  await page.setViewportSize(DESKTOP_SIZE);
  await page.waitForTimeout(LIMITS.settleMs);
  await showUpcomingDay(page, shot);
  assert.deepEqual(violations, [], `CSP violations in the console:\n${violations.join('\n')}`);
}
