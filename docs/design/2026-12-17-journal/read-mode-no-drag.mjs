import assert from 'node:assert/strict';
import { assertSameRelativePosition, LIMITS, openJournal, testId, turnToFirstPageWithElements, waitForTurn } from './journal.mjs';

export default async function ({ page, baseUrl, shot }) {
  await openJournal(page, baseUrl);
  const before = await turnToFirstPageWithElements(page);
  const target = before.reduce((largest, element) => (element.rect.width * element.rect.height > largest.rect.width * largest.rect.height ? element : largest));
  const stage = await testId(page, 'journal-book-stage').boundingBox();
  const startX = target.rect.left + target.rect.width / 2;
  const startY = target.rect.top + target.rect.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - stage.width * LIMITS.swipeFractionOfStage, startY + 4, { steps: LIMITS.swipeSteps });
  await page.mouse.up();
  const turned = await waitForTurn(page, before);
  assert.ok(turned, `swiping across ${target.id} in read mode did not turn the page`);
  await shot('after-swipe');
  await testId(page, 'journal-corner-prev').click();
  const back = await waitForTurn(page, turned);
  assert.ok(back, 'turning back to the swiped page failed');
  const again = back.find((element) => element.id === target.id);
  assert.ok(again, `${target.id} is missing after turning back`);
  assertSameRelativePosition(target, again, 'read-mode swipe');
  for (const key of ['left', 'top']) {
    assert.equal(again.offset[key], target.offset[key], `${target.id} moved on its page (${key} ${target.offset[key]}px → ${again.offset[key]}px) after a read-mode swipe`);
  }
  await shot('back');
}
