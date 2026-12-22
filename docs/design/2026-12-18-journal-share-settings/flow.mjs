import assert from 'node:assert/strict';
import login from '../ui-check/login.mjs';
import { LIMITS, assertOpaque, testId, waitForTurnEnd } from '../2026-12-17-journal-book-v2/flows/book.mjs';

const DESKTOP_MIN_WIDTH = 1024;
const JOURNAL_ENDPOINT = '/api/atlas/journal';
const ME_ENDPOINT = '/api/auth/me';
const LOCALE_STORAGE_KEY = 'wegmarkerl.locale';
const CHAPTER_TITLE = 'Vienna to Salzburg';
const FLOW_LINK = 'ui-check link';
const SEEDED_LINKS = ['Family group chat', 'For Grandma'];
const SAMI_LINK = 'Climbing club';
const OPT_IN_PILL = { height: 40, gapBelowHeader: 8, tolerance: 2 };
const MIN_TOUCH_PX = 44;
const POPOVER_DESIGN_GAP = { min: 6, tolerance: 3 };
const PROBE_TIMEOUT = 2000;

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

async function loginAs(page, baseUrl, name) {
  const original = process.env.WAYMARK_UI_EMAIL;
  process.env.WAYMARK_UI_EMAIL = original.replace(/^[^@]+/, name);
  try {
    await page.context().clearCookies();
    await login({ page, baseUrl });
  } finally {
    process.env.WAYMARK_UI_EMAIL = original;
  }
}

async function chapterOf(page) {
  const journal = await api(page, 'GET', JOURNAL_ENDPOINT);
  const trip = journal.trips.find((candidate) => candidate.title.startsWith(CHAPTER_TITLE));
  assert.ok(trip, `demo precondition: no "${CHAPTER_TITLE}" chapter for this user`);
  return { trip, today: journal.today };
}

async function openChapter(page, baseUrl) {
  const { trip, today } = await chapterOf(page);
  await page.goto(`${baseUrl}/journal/${trip.tripId}`);
  await testId(page, 'book').waitFor({ timeout: LIMITS.waitMs });
  await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').first().waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.settleMs);
  return { trip, today };
}

const present = async (page, id) => (await page.getByTestId(id).count()) > 0;

async function assertNoOverflow(locator, label) {
  const overflow = await locator.evaluate((root) => {
    const wide = [root, ...root.querySelectorAll('*')].filter((node) => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== 'auto' && getComputedStyle(node).overflowX !== 'scroll');
    return wide.map((node) => `${node.tagName}.${String(node.className).slice(0, 40)} ${node.scrollWidth}>${node.clientWidth}`);
  });
  assert.deepEqual(overflow, [], `${label}: content runs wider than its box`);
}

async function assertWithinViewport(locator, viewport, label) {
  const box = await locator.boundingBox();
  assert.ok(box, `${label} has no box`);
  assert.ok(box.x >= -1 && box.x + box.width <= viewport.width + 1, `${label} leaves the screen horizontally (${box.x}..${box.x + box.width} of ${viewport.width})`);
  assert.ok(box.y >= -1 && box.y + box.height <= viewport.height + 1, `${label} leaves the screen vertically (${box.y}..${box.y + box.height} of ${viewport.height})`);
}

async function removeFlowLinks(page, tripId) {
  const links = await api(page, 'GET', `/api/trips/${tripId}/journal/shares`);
  for (const link of links.filter((item) => item.label.startsWith(FLOW_LINK))) await api(page, 'DELETE', `/api/trips/${tripId}/journal/shares/${link.id}`);
}

async function setLocale(page, locale) {
  await api(page, 'PATCH', ME_ENDPOINT, { locale });
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), { key: LOCALE_STORAGE_KEY, value: locale });
}

async function shareLifecycle(page, { trip, today }, shot) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await removeFlowLinks(page, trip.tripId);
  try {
    await testId(page, 'share-open').click();
    const popover = page.getByTestId('share-popover');
    await popover.waitFor({ timeout: LIMITS.waitMs });
    await assertOpaque(page, popover, 'the share popover');
    for (const label of SEEDED_LINKS) await popover.getByText(label, { exact: true }).waitFor({ timeout: LIMITS.waitMs });
    await shot('share-popover-owner');

    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
    await popover.getByTestId('share-link-name').fill(FLOW_LINK);
    await popover.getByRole('radio', { name: /Pick a date|Datum/ }).click();
    const date = popover.getByTestId('share-expiry-date');
    assert.equal(await date.getAttribute('min'), tomorrow, 'the earliest expiry is not tomorrow on the server clock');
    assert.equal(await popover.getByTestId('share-create').isDisabled(), true, 'Create is enabled before a date is picked');
    await date.fill(tomorrow);
    await popover.getByTestId('share-create').click();

    const row = popover.getByTestId('share-link-row').filter({ hasText: FLOW_LINK });
    await row.waitFor({ timeout: LIMITS.waitMs });
    const rows = await popover.getByTestId('share-link-row').evaluateAll((nodes) => nodes.map((node) => node.textContent));
    assert.ok(rows[0].includes(FLOW_LINK), `the new link is not first in the list: ${rows.join(' | ')}`);
    assert.equal(await popover.getByTestId('share-link-name').inputValue(), '', 'the form did not clear after Create');
    assert.equal(await row.getByTestId('share-copy').evaluate((node) => node === document.activeElement), true, 'Copy of the new link does not have focus');
    assert.match(await row.textContent(), /expires|läuft/, 'the link row does not show its expiry');

    await row.getByTestId('share-copy').click();
    await row.getByText(/^(Copied|Kopiert)$/).waitFor({ timeout: PROBE_TIMEOUT });
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    const listed = (await api(page, 'GET', `/api/trips/${trip.tripId}/journal/shares`)).find((link) => link.label === FLOW_LINK);
    assert.ok(listed, 'the created link is not on the server');
    assert.ok(clipboard.endsWith(`/s/${listed.token}`), `the clipboard holds "${clipboard}", not the share address`);
    await shot('share-popover-created');

    await row.getByTestId('share-revoke').click();
    const ask = popover.getByTestId('share-revoke-confirm');
    await ask.waitFor({ timeout: PROBE_TIMEOUT });
    assert.equal(await ask.getByTestId('share-revoke-keep').evaluate((node) => node === document.activeElement), true, 'Keep link does not have focus');
    await shot('share-popover-revoke');
    await page.keyboard.press('Escape');
    await ask.waitFor({ state: 'detached', timeout: PROBE_TIMEOUT });
    assert.equal(await popover.isVisible(), true, 'Escape in the revoke question closed the whole popover');
    await row.getByTestId('share-revoke').click();
    await popover.getByTestId('share-revoke-confirm-yes').click();
    await ask.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
    await popover.getByText(FLOW_LINK, { exact: true }).waitFor({ state: 'detached', timeout: LIMITS.waitMs });
    assert.equal((await api(page, 'GET', `/api/trips/${trip.tripId}/journal/shares`)).some((link) => link.label === FLOW_LINK), false, 'the revoked link is still on the server');
    for (const label of SEEDED_LINKS) assert.equal(await popover.getByText(label, { exact: true }).count(), 1, `"${label}" went missing`);

    await page.keyboard.press('Escape');
    await popover.waitFor({ state: 'detached', timeout: PROBE_TIMEOUT });
    assert.equal(await testId(page, 'share-open').evaluate((node) => node === document.activeElement), true, 'Escape did not return focus to the Share button');
  } finally {
    await removeFlowLinks(page, trip.tripId);
  }
}

async function germanPopovers(page, baseUrl, viewport, shot) {
  const { locale: original } = await api(page, 'GET', ME_ENDPOINT);
  try {
    await setLocale(page, 'de');
    await openChapter(page, baseUrl);
    await testId(page, 'share-open').click();
    const popover = page.getByTestId('share-popover');
    await popover.waitFor({ timeout: LIMITS.waitMs });
    await popover.getByRole('heading', { name: 'Kapitel teilen' }).waitFor();
    await popover.getByText('Family group chat', { exact: true }).waitFor({ timeout: LIMITS.waitMs });
    await page.waitForTimeout(LIMITS.overlayMs);
    await assertNoOverflow(popover, 'the German share popover');
    await assertWithinViewport(popover, viewport, 'the German share popover');
    await shot('share-popover-german');
    const settings = popover.getByTestId('share-chapter-settings');
    await settings.waitFor({ timeout: LIMITS.waitMs });
    await settings.scrollIntoViewIfNeeded();
    await page.waitForTimeout(LIMITS.overlayMs);
    await assertNoOverflow(settings, 'the German chapter settings in the share popover');
    await shot('chapter-settings-german');
    await page.keyboard.press('Escape');
  } finally {
    await setLocale(page, original ?? 'en');
  }
}

async function designPopover(page, shot) {
  await page.getByTestId('design-toggle').click();
  await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(LIMITS.settleMs);
  try {
    for (const [button, popoverId] of [['share-open', 'share-popover']]) {
      await testId(page, button).click();
      const popover = page.getByTestId(popoverId);
      await popover.waitFor({ timeout: LIMITS.waitMs });
      await page.waitForTimeout(LIMITS.overlayMs);
      const { card, flags, page: pageBox } = await page.evaluate((id) => {
        const rect = (node) => node.getBoundingClientRect().toJSON();
        const leaf = document.querySelector('[data-testid="book-leaf-right"]') ?? document.querySelector('[data-testid="book-leaf-left"]');
        return {
          card: rect(document.querySelector(`[data-testid="${id}"]`)),
          page: rect(leaf),
          flags: [...document.querySelectorAll('[data-testid="page-flag"]')].map(rect),
        };
      }, popoverId);
      assert.ok(flags.length > 0, 'designing shows no page flag to keep clear');
      const gap = card.top - pageBox.top;
      assert.ok(gap >= POPOVER_DESIGN_GAP.min - POPOVER_DESIGN_GAP.tolerance, `the ${popoverId} starts ${gap.toFixed(1)}px below the page top, so it covers the page flag`);
      for (const flag of flags) {
        const crosses = card.left < flag.right && card.right > flag.left && card.top < flag.bottom && card.bottom > flag.top;
        assert.equal(crosses, false, `the ${popoverId} covers a page flag`);
      }
      await shot(`${popoverId}-designing`);
      await page.keyboard.press('Escape');
      await popover.waitFor({ state: 'detached', timeout: PROBE_TIMEOUT });
    }
  } finally {
    await page.getByTestId('read-toggle').click();
    await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
  }
}

async function ownerSettings(page, shot) {
  assert.equal(await present(page, 'chapter-settings-open'), false, 'the owner still has a separate settings button');
  await testId(page, 'share-open').click();
  const menu = page.getByTestId('share-popover');
  await menu.waitFor({ timeout: LIMITS.waitMs });
  await assertOpaque(page, menu, 'the share popover');
  const popover = menu.getByTestId('share-chapter-settings');
  await popover.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await popover.getByRole('switch').isChecked(), true, 'the shared switch is off for the seeded shared chapter');
  assert.equal(await popover.getByRole('radiogroup').count(), 0, 'the owner got the editor choice');
  await shot('chapter-settings-owner');

  await popover.getByTestId('chapter-fill-row').click();
  const card = page.getByTestId('fill-mode-card');
  await card.waitFor({ timeout: LIMITS.waitMs });
  await shot('fill-card-from-settings');
  await card.getByTestId('fill-mode-done').click();
  await card.waitFor({ state: 'detached', timeout: PROBE_TIMEOUT });
  assert.equal(await testId(page, 'share-open').evaluate((node) => node === document.activeElement), true, 'closing the fill card did not return focus to the Share button');
}

/** Sharing off and on again resets every member's choice, which is also how the demo is put back as it was found. */
async function toggleSharing(page, baseUrl, tripId, shot) {
  await testId(page, 'share-open').click();
  const popover = page.getByTestId('share-popover').getByTestId('share-chapter-settings');
  await popover.waitFor({ timeout: LIMITS.waitMs });
  await popover.getByRole('switch').click();
  await page.waitForFunction(async (id) => {
    const journal = await (await fetch('/api/atlas/journal', { credentials: 'include' })).json();
    return journal.trips.find((trip) => trip.tripId === id)?.sharedJournalEnabled === false;
  }, tripId, { timeout: LIMITS.waitMs });
  await page.waitForFunction(() => document.querySelector('[data-testid="share-chapter-settings"] [role="switch"]')?.getAttribute('aria-checked') === 'false', null, { timeout: LIMITS.waitMs });
  assert.equal(await testId(page, 'share-open').count(), 1, 'Share vanished while sharing was off for the owner');
  await shot('chapter-settings-sharing-off');
  await popover.getByRole('switch').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="share-chapter-settings"] [role="switch"]')?.getAttribute('aria-checked') === 'true', null, { timeout: LIMITS.waitMs });
  const { trip } = await chapterOf(page);
  assert.equal(trip.sharedJournalEnabled, true, 'sharing is not back on');
  assert.equal(trip.activeChapter.isShared, true, 'the owner is not back in the shared chapter');
  await page.keyboard.press('Escape');
}

async function undecidedEditor(page, baseUrl, shot) {
  const { trip } = await openChapter(page, baseUrl);
  assert.equal(trip.useSharedJournal, null, 'demo precondition: this editor has already chosen');
  const banner = testId(page, 'opt-in-banner');
  await banner.waitFor({ timeout: LIMITS.waitMs });
  const before = await page.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    const banner = document.querySelector('[data-testid="opt-in-banner"]');
    return {
      header: rect('[data-testid="app-header"], header'),
      banner: rect('[data-testid="opt-in-banner"]'),
      frame: rect('[data-testid="book-frame"]'),
      buttons: [...banner.querySelectorAll('button')].map((button) => button.getBoundingClientRect().height),
      before: Boolean(document.querySelector('[data-testid="book-frame"]').compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_PRECEDING),
    };
  });
  assert.ok(Math.abs(before.banner.height - OPT_IN_PILL.height) <= OPT_IN_PILL.tolerance, `the pill is ${before.banner.height}px high, not ${OPT_IN_PILL.height}`);
  assert.ok(Math.abs(before.banner.top - before.header.bottom - OPT_IN_PILL.gapBelowHeader) <= OPT_IN_PILL.tolerance, `the pill lies ${before.banner.top - before.header.bottom}px under the header, not ${OPT_IN_PILL.gapBelowHeader}`);
  assert.ok(before.before, 'the pill does not come before the book in tab order');
  assert.ok(before.buttons.every((height) => Math.abs(height - 32) <= 1), `the pill buttons are ${before.buttons.join(', ')}px high, not 32`);
  assert.ok(before.frame.top >= before.banner.bottom, 'the book overlaps the pill');
  assert.equal(await banner.getByRole('button').count(), 2, 'the pill is not just its two choices (a close button?)');
  await shot('opt-in-pill');

  await testId(page, 'share-open').click();
  await testId(page, 'share-choose').waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await page.getByTestId('share-form').count(), 0, 'an editor who has not chosen was given the create form');
  const settings = page.getByTestId('share-popover').getByTestId('share-chapter-settings');
  await settings.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await settings.getByRole('radio', { name: /Personal|Persönlich/ }).getAttribute('aria-checked'), 'true', 'an editor who has not chosen does not work in a personal chapter');
  await shot('chapter-settings-editor');
  await page.keyboard.press('Escape');

  await banner.getByTestId('opt-in-join').click();
  await banner.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  const after = await chapterOf(page);
  assert.equal(after.trip.useSharedJournal, true, 'joining was not recorded');
  assert.equal(after.trip.activeChapter.isShared, true, 'the book still shows the personal chapter after joining');
  await page.waitForTimeout(LIMITS.settleMs);
  const grown = await page.evaluate(() => document.querySelector('[data-testid="book-frame"]').getBoundingClientRect().height);
  assert.ok(grown > before.frame.height, `the book did not grow back after the pill left (${before.frame.height} to ${grown})`);

  await testId(page, 'share-open').click();
  const explain = testId(page, 'share-explain');
  await explain.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await page.getByTestId('share-form').count(), 0, 'a joined editor was given the create form');
  assert.equal(await page.getByTestId('share-links').count(), 0, 'a joined editor sees a list of links');
  await shot('share-popover-joined');
  assert.equal(await page.getByTestId('share-open-settings').count(), 0, 'the desk menu still sends the joined editor to a second settings card');
  const choice = page.getByTestId('share-popover').getByTestId('share-chapter-settings').getByRole('radio', { name: /Shared|Gemeinsam/ });
  await choice.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await choice.getAttribute('aria-checked'), 'true', 'a joined editor does not have the Shared card selected');
  await page.keyboard.press('Escape');
}

async function editorWithOwnChapter(page, baseUrl, shot) {
  const { trip } = await openChapter(page, baseUrl);
  assert.equal(trip.useSharedJournal, false, 'demo precondition: this editor works in a personal chapter');
  assert.equal(await present(page, 'opt-in-banner'), false, 'an editor who chose already is asked again');
  await testId(page, 'share-open').click();
  const popover = page.getByTestId('share-popover');
  await popover.getByText(SAMI_LINK, { exact: true }).waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await popover.getByText('Family group chat').count(), 0, "an editor sees the owner's links");
  await shot('share-popover-editor-personal');
  await page.keyboard.press('Escape');
}

async function undecidedAgainThenKeep(page, baseUrl, shot) {
  const { trip } = await openChapter(page, baseUrl);
  assert.equal(trip.useSharedJournal, null, 'turning sharing off and on did not reset the choice');
  const banner = testId(page, 'opt-in-banner');
  await banner.waitFor({ timeout: LIMITS.waitMs });
  await banner.getByTestId('opt-in-keep').click();
  await banner.waitFor({ state: 'detached', timeout: LIMITS.waitMs });
  const after = (await chapterOf(page)).trip;
  assert.equal(after.useSharedJournal, false, 'keeping the own chapter was not recorded');
  assert.equal(after.activeChapter.isShared, false, 'the book does not show the personal chapter');
  await testId(page, 'share-open').click();
  await page.getByTestId('share-popover').getByText(SAMI_LINK, { exact: true }).waitFor({ timeout: LIMITS.waitMs });
  await shot('share-popover-editor-kept');
  await page.keyboard.press('Escape');
}

async function viewer(page, baseUrl, shot) {
  await openChapter(page, baseUrl);
  assert.equal(await testId(page, 'share-open').isDisabled(), true, 'a viewer was given Share');
  assert.equal(await present(page, 'opt-in-banner'), false, 'a viewer was shown the opt-in');
  await testId(page, 'chapter-settings-open').click();
  const popover = page.getByTestId('chapter-settings-popover');
  await popover.waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await popover.getByTestId('chapter-fill-row').count(), 1, 'the viewer has no fill row');
  assert.equal(await popover.getByRole('switch').count(), 0, 'a viewer got the shared switch');
  assert.equal(await popover.getByRole('radiogroup').count(), 0, 'a viewer got the editor choice');
  await shot('chapter-settings-viewer');
  await page.keyboard.press('Escape');
}

async function noControlsOnCover(page, baseUrl) {
  await page.goto(`${baseUrl}/journal`);
  await testId(page, 'book-cover').waitFor({ timeout: LIMITS.waitMs });
  assert.equal(await present(page, 'share-open'), true, 'the Share placeholder is missing on the cover');
  assert.equal(await testId(page, 'share-open').isDisabled(), true, 'Share is enabled on the cover');
  assert.equal(await present(page, 'chapter-settings-open'), false, 'Chapter settings show on the cover');
}

async function desktop({ page, baseUrl, viewport, shot }) {
  const state = { membershipsChanged: false };
  const lena = process.env.WAYMARK_UI_EMAIL.split('@')[0];
  assert.equal(lena, 'lena', 'this flow starts as the demo owner (lena@demo.test)');
  try {
    await noControlsOnCover(page, baseUrl);
    const chapter = await openChapter(page, baseUrl);
    const order = await page.getByTestId('desk-actions').evaluate((group) => [...group.querySelectorAll('[data-fold-item]')].map((node) => node.dataset.foldItem));
    assert.deepEqual(order.slice(-2), ['mode', 'share'], `the header order is ${order.join(', ')}`);
    await shareLifecycle(page, chapter, shot);
    await ownerSettings(page, shot);
    await designPopover(page, shot);
    await germanPopovers(page, baseUrl, viewport, shot);

    await loginAs(page, baseUrl, 'jonas');
    state.membershipsChanged = true;
    await undecidedEditor(page, baseUrl, shot);
    await loginAs(page, baseUrl, 'sami');
    await editorWithOwnChapter(page, baseUrl, shot);
    await loginAs(page, baseUrl, 'mara');
    await viewer(page, baseUrl, shot);

    await loginAs(page, baseUrl, lena);
    await openChapter(page, baseUrl);
    await toggleSharing(page, baseUrl, chapter.trip.tripId, shot);
    await loginAs(page, baseUrl, 'sami');
    await undecidedAgainThenKeep(page, baseUrl, shot);
  } finally {
    await restore(page, baseUrl, state, lena);
  }
}

/** Puts the demo and the session back: sharing on with every choice reset (which is how Jonas is undecided again), Sami in his own chapter, signed in as the owner. */
async function restore(page, baseUrl, state, lena) {
  await loginAs(page, baseUrl, lena);
  await page.goto(baseUrl);
  const { trip } = await chapterOf(page);
  const settings = `/api/trips/${trip.tripId}/journal/settings`;
  if (state.membershipsChanged) await api(page, 'PATCH', settings, { sharedJournalEnabled: false });
  if (state.membershipsChanged || !trip.sharedJournalEnabled) await api(page, 'PATCH', settings, { sharedJournalEnabled: true });
  await removeFlowLinks(page, trip.tripId);
  await loginAs(page, baseUrl, 'sami');
  await page.goto(baseUrl);
  const sami = (await chapterOf(page)).trip;
  if (sami.useSharedJournal !== false) await api(page, 'PUT', `/api/trips/${sami.tripId}/journal/membership`, { useSharedJournal: false });
  await loginAs(page, baseUrl, lena);
  await page.goto(baseUrl);
}

async function phone({ page, baseUrl, viewport, shot }) {
  const lena = process.env.WAYMARK_UI_EMAIL.split('@')[0];
  try {
    await openChapter(page, baseUrl);
    assert.equal(await present(page, 'share-open'), false, 'desk buttons show on the phone');
    await testId(page, 'phone-menu').click();
    await page.getByTestId('phone-menu-share').waitFor({ timeout: PROBE_TIMEOUT });
    await shot('phone-menu');
    await page.getByTestId('phone-menu-share').click();
    const sheet = page.getByTestId('share-sheet');
    await sheet.waitFor({ timeout: LIMITS.waitMs });
    await assertOpaque(page, sheet, 'the share sheet');
    await assertNoOverflow(sheet, 'the share sheet');
    await assertWithinViewport(sheet, viewport, 'the share sheet');
    const fields = await sheet.locator('input, button').evaluateAll((nodes) => nodes.filter((node) => node.offsetParent).map((node) => ({ name: node.getAttribute('data-testid') ?? node.getAttribute('aria-label') ?? node.tagName, height: node.getBoundingClientRect().height })));
    const small = fields.filter((field) => field.height < MIN_TOUCH_PX - 1 && field.name !== 'share-expiry-date');
    assert.deepEqual(small, [], `touch targets under ${MIN_TOUCH_PX}px in the share sheet`);
    await shot('phone-share-sheet');
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached', timeout: PROBE_TIMEOUT });

    await testId(page, 'phone-menu').click();
    await page.getByTestId('phone-menu-chapter-settings').click();
    const settings = page.getByTestId('chapter-settings-sheet');
    await settings.waitFor({ timeout: LIMITS.waitMs });
    await assertNoOverflow(settings, 'the settings sheet');
    await shot('phone-settings-sheet');
    await settings.getByTestId('chapter-fill-row').click();
    const card = page.getByTestId('fill-mode-card');
    await card.waitFor({ timeout: LIMITS.waitMs });
    await card.getByTestId('fill-mode-done').click();
    await card.waitFor({ state: 'detached', timeout: PROBE_TIMEOUT });

    await loginAs(page, baseUrl, 'jonas');
    await openChapter(page, baseUrl);
    const banner = testId(page, 'opt-in-banner');
    await banner.waitFor({ timeout: LIMITS.waitMs });
    assert.equal(await banner.getAttribute('data-layout'), 'card', 'the phone opt-in is not a card');
    const buttons = await banner.getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
    assert.ok(buttons.every((box) => box.height >= MIN_TOUCH_PX - 1), 'the opt-in buttons are under 44px high');
    assert.ok(buttons[1].top >= buttons[0].bottom - 1, 'the opt-in buttons are not stacked');
    await assertWithinViewport(banner, viewport, 'the opt-in card');
    await assertNoOverflow(banner, 'the opt-in card');
    await shot('phone-opt-in-card');
  } finally {
    await loginAs(page, baseUrl, lena);
    await page.goto(baseUrl);
  }
}

export default async function (context) {
  const { viewport } = context;
  if (viewport.width >= DESKTOP_MIN_WIDTH) await desktop(context);
  else await phone(context);
}
