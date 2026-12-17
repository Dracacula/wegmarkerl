import assert from 'node:assert/strict';
import { isSpreadView, LIMITS, openJournal, testId } from './journal.mjs';

export default async function ({ page, baseUrl, viewport, shot }) {
  await openJournal(page, baseUrl);
  assert.ok(await testId(page, 'journal-page-1-author').isVisible(), 'title page not visible after opening the book');
  if (!isSpreadView(viewport)) {
    await shot('title-page');
    await testId(page, 'journal-corner-next').click();
  }
  await testId(page, 'journal-page-2-index').waitFor({ timeout: LIMITS.turnTimeoutMs });
  await shot('contents');
}
