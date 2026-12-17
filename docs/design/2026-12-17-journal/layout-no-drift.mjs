import assert from 'node:assert/strict';
import { assertSameRelativePosition, assertSameShape, DESKTOP_MIN_WIDTH, LIMITS, MOBILE_SIZE, openJournal, turnToFirstPageWithElements, visibleElements } from './journal.mjs';

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width < DESKTOP_MIN_WIDTH) return;
  await openJournal(page, baseUrl);
  const desktop = await turnToFirstPageWithElements(page);
  await shot('desktop-spread');
  await page.setViewportSize(MOBILE_SIZE);
  await page.waitForTimeout(LIMITS.settleMs);
  const mobile = await visibleElements(page);
  await shot('same-spread-mobile');
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  const shared = desktop.filter((element) => mobile.some((other) => other.id === element.id));
  assert.ok(shared.length > 0, 'no element of the desktop spread is visible after switching to mobile size');
  for (const element of shared) {
    const other = mobile.find((candidate) => candidate.id === element.id);
    assertSameShape(element, other, 'desktop → mobile');
    assertSameRelativePosition(element, other, 'desktop → mobile');
  }
}
