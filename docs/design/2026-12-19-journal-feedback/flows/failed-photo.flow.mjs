import assert from 'node:assert/strict';
import { LIMITS, openBook, turn } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const TRIGGER = 'button[aria-label^="Open photo"]';
const MISSING = '[data-testid="book-image-missing"]';
const MIN_GROUP = 2;
/** Pages show a small version, the viewer the original of the same photo. */
const originalOf = (url) => url.split('?')[0];

/** The photo groups (gallery, strip) on the visible pages: element id and the image URLs a reader can open. */
const visibleGroups = (page) =>
  page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *) [data-element-id]').evaluateAll(
    (nodes, { layers, trigger }) =>
      nodes
        .filter((node) => !node.closest(layers))
        .map((node) => ({
          id: node.dataset.elementId,
          urls: [...node.querySelectorAll(trigger)].map((button) => button.querySelector('img')?.getAttribute('src')).filter(Boolean),
        })),
    { layers: TURN_LAYERS, trigger: TRIGGER }
  );

async function turnToGroup(page, matches) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    await page.waitForTimeout(LIMITS.settleMs);
    const found = (await visibleGroups(page)).find(matches);
    if (found) return found;
    if (!(await turn(page, 'next'))) return null;
  }
  return null;
}

export default async ({ page, baseUrl, viewport, shot }) => {
  await openBook(page, baseUrl);
  const group = await turnToGroup(page, ({ urls }) => new Set(urls).size >= MIN_GROUP);
  assert.ok(group, 'the demo book needs a gallery or photo strip with at least two photos');
  const broken = group.urls[1];
  const readable = group.urls.filter((url) => url !== broken);

  // A 200 with unreadable bytes fails in the <img> without counting as a failed request in the report.
  await page.route((url) => url.href.endsWith(broken), (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: 'not an image' }));
  await openBook(page, baseUrl);
  const again = await turnToGroup(page, ({ id }) => id === group.id);
  assert.ok(again, 'the photo group is gone after the reload');

  const element = page.locator(`[data-testid="book-page"]:not([data-testid="book-parked"] *) [data-element-id="${group.id}"]`).first();
  await element.locator(MISSING).first().waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await element.locator(`${TRIGGER} ${MISSING}`).count(), 0, 'the failed photo is still a button');
  assert.equal(await element.locator(TRIGGER).count(), readable.length, 'a readable photo lost its button');
  await shot(`failed-photo-page-${viewport.name ?? viewport.width}`);

  await element.locator(TRIGGER).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ timeout: LIMITS.waitMs });
  const seen = [];
  for (let step = 0; step < readable.length; step += 1) {
    assert.equal(await dialog.locator(MISSING).count(), 0, 'the viewer stepped onto the failed photo');
    seen.push(await dialog.locator('img:not([data-testid="lightbox-preview"])').getAttribute('src'));
    const next = dialog.getByRole('button', { name: 'Next photo' });
    if (step < readable.length - 1) await next.click();
  }
  assert.deepEqual(seen, readable.map(originalOf), 'the viewer does not walk the readable photos in order');
  await shot(`failed-photo-viewer-${viewport.name ?? viewport.width}`);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden', timeout: LIMITS.waitMs });

  await element.locator(MISSING).first().click();
  await page.waitForTimeout(LIMITS.settleMs);
  assert.equal(await page.getByRole('dialog').count(), 0, 'a click on the failed photo opened the viewer');
};
