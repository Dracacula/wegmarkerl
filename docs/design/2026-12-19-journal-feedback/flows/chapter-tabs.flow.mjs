import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, settled, undoAll, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
const MIN_HIT_PX = 44;
const MAX_TAB_HEIGHT_PX = 92;
const PICK = { colour: 'oxblood', divider: 'flag' };
const SHOT_DIR = process.env.CHAPTER_TABS_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-chapter-tabs');

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
  await page.waitForTimeout(SETTLE_MS);
}

const rawBook = (page) =>
  page.evaluate(async () => (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json());

const writeBook = (page, documentJson) =>
  page.evaluate(async (json) => {
    const token = (await (await fetch('/api/auth/me', { credentials: 'include' })).json()).csrfToken;
    const current = await (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json();
    const res = await fetch('/api/atlas/journal/book', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ expectedRevision: current.revision, documentJson: json }),
    });
    return res.ok;
  }, documentJson);

const stored = (page) =>
  page.evaluate(async () => {
    const dto = await (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json();
    return JSON.parse(dto.documentJson).contents.chapters ?? {};
  });

const tabLook = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="chapter-tab"]')].map((n) => ({
      divider: n.getAttribute('data-divider'),
      bg: getComputedStyle(n).backgroundColor,
      clip: getComputedStyle(n).clipPath,
      height: n.getBoundingClientRect().height,
      lines: n.querySelector('[data-tab-label]') ? n.querySelector('[data-tab-label]').getBoundingClientRect().height : 0,
    })),
  );

async function press(locator, touch) {
  if (touch) await locator.tap();
  else await locator.click();
  await locator.page().waitForTimeout(SETTLE_MS);
}

async function desk(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const original = await rawBook(page);
  const before = await stored(page);
  let failure;
  try {
    const tabs = await tabLook(page);
    assert.ok(tabs.length > 1, 'desk: no fore-edge tabs');
    for (const tab of tabs) assert.ok(tab.height <= MAX_TAB_HEIGHT_PX + 1, `desk: a tab grew to ${tab.height}px`);
    await shot('desk-tabs-light');
    await setTheme(page, true);
    await shot('desk-tabs-dark');
    await setTheme(page, false);

    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid="design-toggle"][aria-checked="true"]').waitFor({ timeout: LIMITS.waitMs });
    await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
    const chapterTab = page.getByTestId('chapter-tab').nth(1);
    await chapterTab.click();
    await page.waitForTimeout(SETTLE_MS * 3);
    await page.getByTestId('tray-tab-page-chapter-tab').click();
    const first = (await tabLook(page))[1];
    await press(page.getByTestId(`chapter-tab-colour-${PICK.colour}`), false);
    await press(page.getByTestId(`chapter-tab-divider-${PICK.divider}`), false);
    const after = (await tabLook(page))[1];
    assert.notEqual(after.bg, first.bg, `desk: the tab colour did not change (${first.bg} -> ${after.bg})`);
    assert.equal(after.divider, PICK.divider, 'desk: the divider did not change');
    assert.notEqual(after.clip, first.clip, 'desk: the tab shape did not change');
    await shot('desk-tabs-picked-light');
    await setTheme(page, true);
    await shot('desk-tabs-picked-dark');
    await setTheme(page, false);

    await press(page.getByTestId('chapter-tab-colour-brass'), false);
    assert.notEqual((await tabLook(page))[1].bg, after.bg, 'desk: a second colour pick did not apply');
    await page.getByTestId('design-undo').click();
    await page.waitForTimeout(SETTLE_MS);
    assert.equal((await tabLook(page))[1].bg, after.bg, 'desk: undo did not restore the previous colour');
    await page.getByTestId('design-undo').click();
    await page.getByTestId('design-undo').click();
    await page.waitForTimeout(SETTLE_MS);
    const undone = (await tabLook(page))[1];
    assert.equal(undone.bg, first.bg, 'desk: undo did not restore the original colour');
    assert.equal(undone.divider, first.divider, 'desk: undo did not restore the original divider');

    await press(page.getByTestId(`chapter-tab-colour-${PICK.colour}`), false);
    await press(page.getByTestId(`chapter-tab-divider-${PICK.divider}`), false);
    await settled(page, saves);
    await page.reload();
    await page.getByTestId('chapter-tab').first().waitFor({ timeout: LIMITS.waitMs });
    const reloaded = (await tabLook(page))[1];
    assert.equal(reloaded.divider, PICK.divider, 'desk: the divider did not persist');
    assert.equal(reloaded.bg, after.bg, 'desk: the colour did not persist');
  } catch (error) {
    failure = error;
  }
  await undoAll(page);
  await settled(page, saves);
  const restoredOk = await writeBook(page, original.documentJson);
  if (!failure) assert.ok(restoredOk, 'desk: the demo book could not be restored');
  if (!failure) assert.deepEqual(await stored(page), before, 'desk: the chapter looks were not restored');
  if (failure) throw failure;
}

async function phone(page, baseUrl, shot) {
  await openBook(page, baseUrl);
  await page.getByTestId('chapter-flags').waitFor({ timeout: LIMITS.waitMs });
  const box = await page.getByTestId('chapter-flags').boundingBox();
  assert.ok(box.width >= MIN_HIT_PX - 1, `phone: the flag strip is ${box.width}px wide`);
  const flags = await page.getByTestId('chapter-flag').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().width));
  assert.ok(flags.length > 1, 'phone: no flags');
  for (const width of flags) assert.ok(width <= 11, `phone: a flag is ${width}px wide`);
  await shot('phone-flags');
  // A note or tab marker may lie over part of the strip; the rest of it stays pressable.
  const free = await page.evaluate(({ x, y, width, height }) => {
    for (let at = y + 4; at < y + height; at += 4) if (document.elementFromPoint(x + width - 4, at)?.closest('[data-testid="chapter-flags"]')) return { x: x + width - 4, y: at };
    return null;
  }, box);
  assert.ok(free, 'phone: markers cover the whole flag strip');
  await page.touchscreen.tap(free.x, free.y);
  await page.getByTestId('page-sheet').waitFor({ timeout: LIMITS.waitMs });
  const names = await page.getByTestId('page-sheet').innerText();
  assert.match(names, /Contents|Inhalt/, 'phone: the chapter list is missing Contents');
  assert.ok(names.trim().split('\n').length > 2, 'phone: the chapter list shows no chapter names');
  await page.waitForTimeout(SETTLE_MS * 2);
  await shot('phone-chapter-sheet');
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) await desk(page, baseUrl, shot);
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const mobile = await context.newPage();
  await mkdir(SHOT_DIR, { recursive: true });
  try {
    await phone(mobile, baseUrl, (name) => mobile.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) }));
  } finally {
    await context.close();
  }
}
