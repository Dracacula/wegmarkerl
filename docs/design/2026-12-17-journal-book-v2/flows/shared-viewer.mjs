import assert from 'node:assert/strict';
import { LIMITS, MOBILE_SIZE, DESKTOP_SIZE, assertPageRatio, pageBoxes, testId, turn, waitForTurnEnd } from './book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const JOURNAL_ENDPOINT = '/api/atlas/journal';
const OWNER_ONLY = ['design-toggle', 'read-toggle', 'tray', 'quick-add', 'add-page-sheet', 'page-move-later', 'page-delete', 'page-duplicate', 'chapter-tab', 'book-contents', 'book-endpaper'];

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

const hasShownDay = (trip, today) => (trip.days ?? []).some((day) => day.date && day.date <= today);

/** A link that already exists is used as it is; a link the flow creates is the one it deletes. */
async function journalLink(page) {
  const journal = await api(page, 'GET', JOURNAL_ENDPOINT);
  const trip = journal.trips.find((candidate) => hasShownDay(candidate, journal.today));
  assert.ok(trip, 'demo precondition: no trip with a journal day that has already begun');
  const listUrl = `/api/trips/${trip.tripId}/journal/shares`;
  const existing = (await api(page, 'GET', listUrl)).find((link) => !link.revokedAt);
  if (existing) return { token: existing.token };
  const created = await api(page, 'POST', listUrl, {
    label: 'ui-check shared viewer',
    scopeType: 'Journal',
    scopedDayIds: [],
    scopedStopIds: [],
    includePrivateNotes: false,
    includeTickets: false,
    expiresAt: null,
    includeJournal: false,
  });
  return { token: created.token, remove: () => api(page, 'DELETE', `${listUrl}/${created.id}`) };
}

async function assertReadOnly(page, label) {
  for (const id of OWNER_ONLY) assert.equal(await page.getByTestId(id).count(), 0, `${label}: "${id}" is on a share link`);
  assert.equal(await page.locator('[contenteditable="true"], textarea').count(), 0, `${label}: something takes typing on a share link`);
}

// One pass resizes the window itself, so the mobile pass of the runner has nothing left to add.
export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width < DESKTOP_MIN_WIDTH) return;
  await page.goto(baseUrl);
  const link = await journalLink(page);
  try {
    await page.goto(`${baseUrl}/s/${link.token}`);
    await testId(page, 'book').waitFor({ timeout: LIMITS.waitMs });

    await testId(page, 'book-cover').waitFor({ timeout: LIMITS.waitMs });
    assert.equal((await pageBoxes(page)).length, 0, 'the closed book shows a page');
    await assertReadOnly(page, 'closed cover');
    await shot('shared-closed-cover');

    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="book-page"]:not([data-testid="book-parked"] *)').length === 2, null, { timeout: LIMITS.waitMs });
    const spread = await pageBoxes(page);
    for (const box of spread) assertPageRatio(box, 'shared desktop');
    const kinds = await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll((nodes) => nodes.map((node) => node.dataset.pageKind));
    assert.deepEqual(kinds, ['opener', 'day'], 'the first spread is not the opener facing the first day');
    await assertReadOnly(page, 'spread');
    await shot('shared-desktop-spread');

    await page.setViewportSize(MOBILE_SIZE);
    await page.waitForTimeout(LIMITS.settleMs);
    const phone = await pageBoxes(page);
    assert.equal(phone.length, 1, 'phone shows one page');
    assertPageRatio(phone[0], 'shared phone');
    assert.ok(await turn(page, 'next'), 'a second page cannot be reached on the phone');
    await assertReadOnly(page, 'phone');
    await shot('shared-phone-page');
  } finally {
    await page.setViewportSize(DESKTOP_SIZE);
    await link.remove?.();
  }
}
