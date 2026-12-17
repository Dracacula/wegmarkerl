import assert from 'node:assert/strict';
import { DESKTOP_MIN_WIDTH, LIMITS, openJournal, testId } from './journal.mjs';

export default async function ({ page, baseUrl, viewport, shot }) {
  await openJournal(page, baseUrl);
  await testId(page, 'journal-design-toggle').click();
  const toolbox = testId(page, 'journal-design-toolbox');
  await toolbox.waitFor();
  await page.waitForTimeout(LIMITS.settleMs);
  const box = await toolbox.boundingBox();
  const edge = LIMITS.edgeTolerancePx;
  assert.ok(box.x >= -edge && box.y >= -edge, `toolbox starts off-screen at (${box.x}, ${box.y})`);
  assert.ok(box.x + box.width <= viewport.width + edge, `toolbox overflows the right edge (${Math.round(box.x + box.width)}px > ${viewport.width}px)`);
  assert.ok(box.y + box.height <= viewport.height + edge, `toolbox overflows the bottom edge (${Math.round(box.y + box.height)}px > ${viewport.height}px)`);
  if (viewport.width >= DESKTOP_MIN_WIDTH) {
    assert.ok(box.height <= viewport.height * LIMITS.toolboxMaxHeightFraction, `floating toolbox is ${Math.round(box.height)}px tall, over ${LIMITS.toolboxMaxHeightFraction * 100}% of the viewport`);
  } else {
    assert.ok(box.width >= viewport.width * LIMITS.bottomSheetMinWidthFraction, `mobile toolbox is ${Math.round(box.width)}px wide, not a bottom sheet`);
    assert.ok(box.y + box.height >= viewport.height - edge, 'mobile toolbox is not anchored to the bottom');
  }
  await shot('toolbox');
  await testId(page, 'journal-toolbox-minimize').click();
  await toolbox.waitFor({ state: 'detached', timeout: LIMITS.turnTimeoutMs });
  await shot('minimized');
}
