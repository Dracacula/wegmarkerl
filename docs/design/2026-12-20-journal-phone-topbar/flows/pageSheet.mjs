import assert from 'node:assert/strict';
import { LIMITS, openBook, waitForTurnEnd } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const CLOSE_ATTEMPTS = 3;
export const SHEET = '[data-testid="page-sheet"]';

export const sheetOf = (page) => page.locator(SHEET);
export const railItems = (page) => sheetOf(page).getByTestId('page-rail-item');

export async function openSheet(page) {
  if (await sheetOf(page).count()) return sheetOf(page);
  await page.getByTestId('page-counter').click();
  await sheetOf(page).waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.overlayMs);
  return sheetOf(page);
}

export async function closeSheet(page) {
  for (let attempt = 0; attempt < CLOSE_ATTEMPTS && (await sheetOf(page).count()); attempt += 1) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(LIMITS.overlayMs);
  }
  await sheetOf(page).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
}

/** Opens the sheet, taps the nth rail page and waits for the sheet to close and the turn to end. */
export async function jumpToRail(page, index) {
  await openSheet(page);
  await railItems(page).nth(index).click();
  await sheetOf(page).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await waitForTurnEnd(page);
  await page.waitForTimeout(LIMITS.settleMs);
}

export async function railCount(page) {
  await openSheet(page);
  const count = await railItems(page).count();
  await closeSheet(page);
  return count;
}

export async function counterText(page) {
  return (await page.getByTestId('page-counter').innerText()).replace(/\s+/g, '');
}

export async function openChapter(page, title) {
  await openSheet(page);
  await sheetOf(page).getByTestId('page-sheet-chapters').click();
  await sheetOf(page).getByTestId('phone-chapter').filter({ hasText: title }).first().click();
  await sheetOf(page).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  await waitForTurnEnd(page);
  assert.ok(await page.getByTestId('page-counter').isVisible(), 'the page counter is missing after choosing a chapter');
}

export async function openOwnChapter(page, baseUrl) {
  const trips = await page.evaluate(async () => (await (await fetch('/api/atlas/journal', { credentials: 'include' })).json()).trips);
  const trip = trips.find((candidate) => candidate.activeChapter && candidate.role === 'Owner');
  assert.ok(trip, 'demo precondition: no owned trip with a chapter');
  await openBook(page, baseUrl, `/journal/${trip.tripId}`);
  await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.settleMs);
}
