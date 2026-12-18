import assert from 'node:assert/strict';
import { JOURNAL_ROUTE, LIMITS, openBook } from './book.mjs';

const ME_ENDPOINT = '/api/auth/me';
const JOURNAL_ENDPOINT = '/api/atlas/journal';
const LOCALE_STORAGE_KEY = 'wegmarkerl.locale';
const DESKTOP_MIN_WIDTH = 1024;
const SIZES = [
  { width: 1100, height: 800 },
  { width: 1024, height: 768 },
];
const LOCALES = ['en', 'de'];
const CLEARANCE_PX = 16;
const ROUNDING_PX = 1;

const api = (page, method, path, body) =>
  page.evaluate(
    async ({ method, path, body }) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      const response = await fetch(path, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}`);
      return response.status === 204 ? null : response.json();
    },
    { method, path, body },
  );

/** A chapter page carries Share and Chapter settings too, so the group is measured at its fullest there. */
async function openChapterBook(page, baseUrl) {
  const { trips } = await api(page, 'GET', JOURNAL_ENDPOINT);
  const trip = trips.find((candidate) => candidate.activeChapter && candidate.role !== 'Viewer');
  assert.ok(trip, 'demo precondition: no trip with an editable chapter');
  await openBook(page, baseUrl, `${JOURNAL_ROUTE}/${trip.tripId}`);
  await page.getByTestId('share-open').waitFor({ timeout: LIMITS.waitMs });
  await page.getByTestId('chapter-settings-open').waitFor({ timeout: LIMITS.waitMs });
}

async function setLocale(page, baseUrl, locale) {
  await api(page, 'PATCH', ME_ENDPOINT, { locale });
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), { key: LOCALE_STORAGE_KEY, value: locale });
  await openChapterBook(page, baseUrl);
  assert.equal(await page.getByTestId('book').getAttribute('lang'), locale, `the book is not in ${locale}`);
}

async function headerBoxes(page) {
  return page.getByTestId('desk-actions').evaluate((group) => {
    const rect = (node) => node.getBoundingClientRect().toJSON();
    const header = group.closest('header');
    return {
      header: rect(header),
      row: rect(group.parentElement),
      group: rect(group),
      switcher: rect(document.querySelector('[data-testid="desk-switch"]')),
    };
  });
}

function assertHeader(boxes, label) {
  const switchRight = boxes.switcher.right;
  const clearance = boxes.group.left - switchRight;
  const navClearance = boxes.row.left - switchRight;
  const centreOffset = boxes.switcher.left + boxes.switcher.width / 2 - (boxes.header.left + boxes.header.width / 2);
  console.log(`header-fold ${label}: group clear of the switch by ${clearance.toFixed(1)}px (nav ${navClearance.toFixed(1)}px), switch ${centreOffset.toFixed(1)}px off the header centre`);
  assert.ok(navClearance >= CLEARANCE_PX - ROUNDING_PX, `${label}: the header's right side is only ${navClearance.toFixed(1)}px clear of the switch`);
  assert.ok(clearance >= CLEARANCE_PX - ROUNDING_PX, `${label}: the action group is only ${clearance.toFixed(1)}px clear of the switch`);
  assert.ok(Math.abs(centreOffset) <= ROUNDING_PX, `${label}: the switch is ${centreOffset.toFixed(1)}px off the header centre`);
  assert.ok(boxes.row.right <= boxes.header.right + ROUNDING_PX, `${label}: the header's right side runs ${(boxes.row.right - boxes.header.right).toFixed(1)}px out of the header`);
}

async function enterDesign(page) {
  await page.getByTestId('design-toggle').click();
  await page.getByTestId('design-done').waitFor({ timeout: LIMITS.waitMs });
}

async function leaveDesign(page) {
  await page.getByTestId('design-done').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
}

/** The app header's book actions fold by room: at 1100 and 1024 px, reading and designing, in English and German, they stay clear of the centred switch. */
export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width < DESKTOP_MIN_WIDTH) return;
  await openChapterBook(page, baseUrl);
  const { locale: original } = await api(page, 'GET', ME_ENDPOINT);
  try {
    for (const locale of LOCALES) {
      await setLocale(page, baseUrl, locale);
      for (const size of SIZES) {
        await page.setViewportSize(size);
        await page.waitForTimeout(LIMITS.settleMs);
        const where = `${locale} ${size.width}x${size.height}`;
        assertHeader(await headerBoxes(page), `${where} reading`);
        await shot(`header-fold-${locale}-${size.width}-reading`);
        await enterDesign(page);
        await page.waitForTimeout(LIMITS.settleMs);
        assertHeader(await headerBoxes(page), `${where} designing`);
        await shot(`header-fold-${locale}-${size.width}-designing`);
        await leaveDesign(page);
      }
      await page.setViewportSize(viewport);
    }
  } finally {
    await page.setViewportSize(viewport);
    if (original) await api(page, 'PATCH', ME_ENDPOINT, { locale: original });
    if (original) await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), { key: LOCALE_STORAGE_KEY, value: original });
  }
}
