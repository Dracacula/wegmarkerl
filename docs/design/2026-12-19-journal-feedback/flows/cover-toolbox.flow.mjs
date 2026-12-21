import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, settled, undoAll, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
const LANDSCAPE_SETTLE_MS = 1000;
const MIN_HIT_PX = 44;
const SLACK_PX = 1;
const LANDSCAPE_SIZE = Object.freeze({ width: 844, height: 390 });
const SHOT_DIR = process.env.COVER_TOOLBOX_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-cover-toolbox');
const TAB_IDS = ['material', 'label', 'photo'];

const tabId = (page) => page.getByTestId('tray').locator('[role=tab][aria-selected=true]').getAttribute('data-testid');
const linenOf = (page) => page.getByTestId('book-cover-face').getAttribute('data-linen');

async function enterDesign(page) {
  if ((await page.getByTestId('design-toggle').getAttribute('aria-checked')) !== 'true') {
    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  }
  await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
}

async function assertToolbox(page, label, touch) {
  const tabs = await page.getByTestId('tray').getByRole('tab').evaluateAll((nodes) => nodes.map((n) => n.dataset.testid));
  assert.deepEqual(tabs, TAB_IDS.map((id) => `tray-tab-${id}`), `${label}: the cover toolbox tabs are wrong`);
  assert.equal(await tabId(page), 'tray-tab-material', `${label}: Material is not the active tab`);
  assert.equal(await page.getByTestId('material-samples').count(), 0, `${label}: material samples still show`);
  const report = await page.evaluate((min) => {
    const board = document.querySelector('[data-testid="book-board"], [data-testid="book"]')?.getBoundingClientRect();
    const tray = document.querySelector('[data-testid="tray"]');
    const hits = [...tray.querySelectorAll('[role=tab], [data-testid="tray-panel"] button')].filter((n) => n.getBoundingClientRect().width > 0);
    const grown = (n) => {
      const r = n.getBoundingClientRect();
      const before = getComputedStyle(n, '::before');
      const scale = n.offsetWidth ? r.width / n.offsetWidth : 1;
      const ext = before.position === 'absolute' ? { w: (parseFloat(before.width) || 0) * scale, h: (parseFloat(before.height) || 0) * scale } : { w: 0, h: 0 };
      return { width: Math.max(r.width, ext.w), height: Math.max(r.height, ext.h) };
    };
    const small = hits.map((n) => ({ n: n.dataset.testid, r: grown(n) })).filter(({ r }) => r.width < min - 0.5 || r.height < min - 0.5).map(({ n, r }) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`);
    const t = tray.getBoundingClientRect();
    const book = document.querySelector('[data-testid="book-cover-face"]')?.getBoundingClientRect();
    return { small, board: board && { l: board.left, r: board.right, t: board.top, b: board.bottom }, tray: { l: t.left, r: t.right, t: t.top, b: t.bottom }, book: book && { l: book.left, r: book.right, t: book.top, b: book.bottom }, count: hits.length };
  }, MIN_HIT_PX);
  assert.ok(report.count >= 3, `${label}: the toolbox has no controls`);
  if (touch) assert.deepEqual(report.small, [], `${label}: touch targets under ${MIN_HIT_PX} px: ${report.small.join(", ")}`);
  return report;
}

function assertClear(report, label) {
  const { tray, book } = report;
  const overlap = Math.min(tray.r, book.r) - Math.max(tray.l, book.l) > SLACK_PX && Math.min(tray.b, book.b) - Math.max(tray.t, book.t) > SLACK_PX;
  assert.ok(!overlap, `${label}: the toolbox overlaps the cover`);
}

async function run(page, baseUrl, shot, touch, label, { checkLandscape = false } = {}) {
  await openBook(page, baseUrl);
  const before = await bookState(page);
  const saves = watchSaves(page);
  let failure;
  try {
    await enterDesign(page);
    const report = await assertToolbox(page, label, touch);
    assertClear(report, label);
    await shot(`${label}-cover-design`);

    const height = (await page.getByTestId('tray').boundingBox()).height;
    const original = await linenOf(page);
    const swatch = page.locator('[data-testid^="cover-linen-"][aria-pressed="false"]').first();
    const pick = await swatch.getAttribute('data-testid');
    await swatch.click();
    await page.waitForTimeout(SETTLE_MS);
    assert.notEqual(await linenOf(page), original, `${label}: ${pick} did not change the cover linen`);
    await page.getByTestId('tray-tab-label').click();
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await tabId(page), 'tray-tab-label', `${label}: the Label tab did not open`);
    const tinted = await page.evaluate(() => {
      const tab = document.querySelector('[data-testid="tray-tab-label"]');
      const rule = document.querySelector('[data-testid="tray-rule"]');
      const side = document.querySelector('[data-testid="tray"][data-variant="side"]');
      return { tab: getComputedStyle(tab).color, rule: rule ? getComputedStyle(rule).backgroundColor : getComputedStyle(side).borderLeftColor, plain: getComputedStyle(document.querySelector('[data-testid="tray-tab-photo"]')).color };
    });
    assert.notEqual(tinted.tab, tinted.plain, `${label}: the active Label tab is not tinted`);
    assert.ok(tinted.rule, `${label}: the toolbox rule has no colour`);
    assert.ok(Math.abs((await page.getByTestId('tray').boundingBox()).height - height) <= SLACK_PX, `${label}: switching tab resized the toolbox`);
    await shot(`${label}-label-tab`);
    await assertControlsFit(page, `${label} label`);

    await page.getByTestId('design-undo').click();
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await linenOf(page), original, `${label}: undo did not bring the linen back`);

    await page.getByTestId('tray-tab-label').click();
    await page.getByTestId('cover-shape-label').click();
    await page.getByTestId('book-cover-label').waitFor({ timeout: LIMITS.waitMs });
    assert.equal(await page.getByTestId('book-cover-face').getAttribute('data-front'), 'label', `${label}: Plate did not put the label on the cover`);
    await shot(`${label}-label-front`);

    await page.getByTestId('tray-tab-photo').click();
    await page.getByTestId('cover-photo-tile').waitFor({ timeout: LIMITS.waitMs });
    await assertControlsFit(page, `${label} photo`);
    if (checkLandscape) await shot(`${label}-photo-tab`);
  } catch (error) {
    failure = error;
  }
  await undoAll(page);
  await settled(page, saves);
  await assertBookRestored(page, before);
  if (failure) throw failure;
}

async function landscape(phone, shot) {
  await phone.setViewportSize(LANDSCAPE_SIZE);
  await phone.waitForTimeout(LANDSCAPE_SETTLE_MS);
  await enterDesign(phone);
  assert.equal(await phone.getByTestId('tray').getAttribute('data-variant'), 'side', 'landscape: the toolbox is not the side column');
  const report = await assertToolbox(phone, 'landscape', true);
  assertClear(report, 'landscape');
  await shot('landscape-cover-design');
  for (const id of TAB_IDS) {
    await phone.getByTestId(`tray-tab-${id}`).click();
    await assertControlsFit(phone, `landscape ${id}`);
  }
  await phone.getByTestId('tray-tab-material').click();
}

async function assertControlsFit(page, label) {
  const { clipped, touching } = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="tray-panel"]').getBoundingClientRect();
    const rects = [...document.querySelectorAll('[data-testid="tray-panel"] button, [data-testid="tray-panel"] [contenteditable], [data-testid="tray-panel"] input')]
      .map((n) => ({ id: n.dataset.testid ?? n.tagName, r: n.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0);
    const clipped = rects.filter(({ r }) => r.right > panel.right + 0.5 || r.left < panel.left - 0.5).map(({ id }) => id);
    const touching = [];
    rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => {
      // A swatch's button is a hit area around a smaller visible dot, so swatches may touch; chips are their button and must not.
      const room = /^cover-linen-/.test(a.id) || /^cover-linen-/.test(b.id) ? 0.5 : -1;
      if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > room && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > room) touching.push(`${a.id}/${b.id}`);
    }));
    return { clipped, touching };
  });
  assert.deepEqual(clipped, [], `${label}: controls run past the toolbox: ${clipped.join(', ')}`);
  assert.deepEqual(touching, [], `${label}: controls touch or overlap: ${touching.join(', ')}`);
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await run(page, baseUrl, shot, false, 'desk');
    return;
  }
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  await mkdir(SHOT_DIR, { recursive: true });
  const shotPhone = (name) => phone.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
  try {
    await run(phone, baseUrl, shotPhone, true, 'phone');
    await landscape(phone, shotPhone);
  } finally {
    await context.close();
  }
}
