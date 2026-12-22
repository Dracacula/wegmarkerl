import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, settled, turn, undoAll, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
const FIT_SLACK = 0.5;
const SHOT_DIR = process.env.STAMPS_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-stamps');
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
/** The scratch foil is of the metal of the cover; a blind cover has none, so its stamps take silver. */
const FOIL_INK = { brass: 'rgb(53, 38, 10)', silver: 'rgb(21, 34, 43)', blind: 'rgb(21, 34, 43)' };
const OUTLINE_TAG = { visa: 'rect', round: 'circle', rectangle: 'rect', oval: 'ellipse', diamond: 'polygon', 'wax-seal': 'path' };

const press = async (page, at, touch) => (touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));

/** Stamps of one kind on the pages in view; `design` reads the foil or ink attribute. */
async function stampsOnScreen(page, kind) {
  return page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)').evaluateAll(
    (pages, { kind, layers }) =>
      pages
        .filter((p) => !p.closest(layers))
        .flatMap((p) =>
          [...p.querySelectorAll(`[data-testid^="book-stamp-${kind}-"]`)].map((n) => {
            const b = n.getBoundingClientRect();
            const host = n.closest('[data-element-id]');
            return {
              code: n.dataset.testid.split('-').pop(),
              design: n.dataset.foilDesign ?? n.dataset.stampStyle ?? null,
              elementId: host?.dataset.elementId ?? null,
              x: b.x + b.width / 2,
              y: b.y + b.height / 2,
              onScreen: b.width > 0 && b.x >= 0 && b.right <= innerWidth && b.y >= 0 && b.bottom <= innerHeight,
            };
          })
        ),
    { kind, layers: TURN_LAYERS }
  );
}

/** Looks at the pages in view, then turns forward to the end and back to the cover. */
async function findStamp(page, kind) {
  for (const direction of ['next', 'prev']) {
    for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
      const found = (await stampsOnScreen(page, kind)).filter((s) => s.onScreen && s.elementId);
      if (found.length > 0) return found[0];
      if (!(await turn(page, direction))) break;
    }
  }
  return null;
}

async function enterDesign(page) {
  if ((await page.getByTestId('design-toggle').getAttribute('aria-checked')) !== 'true') {
    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  }
  await page.waitForTimeout(SETTLE_MS);
}

/** The foil is cut to its design, painted with the brass gradient, and every word sits inside it. */
async function assertFoil(page, code, design, label) {
  const report = await page.evaluate(
    ({ code, tag }) => {
      const svg = document.querySelector(`[data-testid="book-stamp-foil-${code}"]:not([data-testid="book-parked"] *)`);
      const outline = svg.querySelector('g[filter] > *');
      const stops = [...svg.querySelectorAll('linearGradient stop')].map((s) => getComputedStyle(s).stopColor);
      const frame = svg.querySelector('g[fill="none"]');
      const ink = getComputedStyle(svg.querySelector('g[text-anchor]')).fill;
      const out = [];
      for (const text of svg.querySelectorAll('text')) {
        const b = text.getBBox();
        const corners = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]];
        const inside = corners.every(([x, y]) => outline.isPointInFill(new DOMPoint(x, y)));
        if (!inside) out.push(text.textContent);
      }
      return { tag: outline.tagName.toLowerCase(), fill: outline.getAttribute('fill'), stops, frameOpacity: frame.getAttribute('opacity'), ink, outside: out, text: svg.textContent };
    },
    { code, tag: OUTLINE_TAG[design] }
  );
  assert.equal(report.tag, OUTLINE_TAG[design], `${label}: the foil is not cut to the ${design} silhouette (got <${report.tag}>)`);
  assert.match(report.fill, /^url\(#/, `${label}: the foil is not painted with the gradient`);
  assert.equal(new Set(report.stops).size, 3, `${label}: the foil gradient lost its stops: ${report.stops}`);
  assert.equal(report.frameOpacity, '0.55', `${label}: hairline frame is not at 55 %`);
  const foil = await page.evaluate(() => document.documentElement.dataset.bookFoil);
  assert.equal(report.ink, FOIL_INK[foil], `${label}: the text on a ${foil} foil is ${report.ink}`);
  assert.match(report.text, /Unlock/, `${label}: no unlock text`);
  assert.match(report.text, /OPEN ATLAS/, `${label}: no open-atlas text`);
  assert.deepEqual(report.outside, [], `${label}: words stick out of the ${design} foil`);
}

const atlasUrl = (code) => new RegExp(`/atlas\\?focus=${code}$`);

async function assertOpensAtlas(page, baseUrl, stamp, touch) {
  const button = () => page.locator(`[data-testid="book-stamp-foil-${stamp.code}"]:not([data-testid="book-parked"] *)`).locator('xpath=ancestor::button[1]');
  assert.equal(await button().count(), 1, 'the locked stamp is not one button in read mode');
  assert.match(await button().getAttribute('aria-label'), /Unlock .+ on the Atlas/, 'the foil button does not say it unlocks the country');
  await press(page, stamp, touch);
  await page.waitForURL(atlasUrl(stamp.code), { timeout: LIMITS.waitMs });
  if (touch) return;
  await page.goBack();
  await openBook(page, baseUrl);
  const again = await findStamp(page, 'foil');
  await page.locator(`[data-testid="book-stamp-foil-${again.code}"]:not([data-testid="book-parked"] *)`).locator('xpath=ancestor::button[1]').focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(atlasUrl(again.code), { timeout: LIMITS.waitMs });
}

const optionIds = (page, field) => page.locator(`[data-testid="tray-panel"] [data-testid^="option-${field}-"]`).evaluateAll((n) => n.map((e) => e.dataset.testid.replace(/^option-[^-]+-/, '')));

async function selectStamp(page, kind, touch, shot, name) {
  const stamp = await findStamp(page, kind);
  assert.ok(stamp, `no ${kind} stamp on any page`);
  const box = await page.locator(`[data-element-id="${stamp.elementId}"]:not([data-testid="book-parked"] *)`).first().boundingBox();
  await press(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, touch);
  await page.getByTestId('tray-tab-element').waitFor({ timeout: LIMITS.waitMs });
  await page.waitForTimeout(SETTLE_MS);
  if (shot) await shot(name);
  return stamp;
}

async function run(page, baseUrl, shot, touch) {
  await openBook(page, baseUrl);
  const before = await bookState(page);
  const saves = watchSaves(page);
  let failure;
  try {
    const locked = await findStamp(page, 'foil');
    assert.ok(locked, 'the demo book has no stamp under foil');
    await assertFoil(page, locked.code, locked.design, `read ${locked.code}`);
    await shot(`foil-${locked.design}`);
    const inked = await findStamp(page, 'ink');
    assert.ok(inked, 'the demo book has no inked stamp');
    assert.ok(inked.design, 'an inked stamp carries no design');
    await shot(`ink-${inked.design}`);
    await openBook(page, baseUrl);
    await assertOpensAtlas(page, baseUrl, await findStamp(page, 'foil'), touch);
    await openBook(page, baseUrl);

    await enterDesign(page);
    const lockedStamp = await selectStamp(page, 'foil', touch, shot, 'element-tab-locked');
    const lockedDesigns = await optionIds(page, 'stampStyle');
    assert.equal(lockedDesigns[0], 'visa', `the Visa box does not come first: ${lockedDesigns}`);
    assert.equal((await optionIds(page, 'inkColor')).length, 0, 'a locked stamp still offers the ink colours');
    const foil = page.locator(`[data-testid="book-stamp-foil-${lockedStamp.code}"]`).first();
    for (const design of ['round', 'visa']) {
      await page.getByTestId(`option-stampStyle-${design}`).click();
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await foil.getAttribute('data-foil-design'), design, `choosing ${design} did not reshape the foil`);
      await assertFoil(page, lockedStamp.code, design, `design ${design}`);
      await shot(`foil-${design}-chosen`);
    }

    await page.keyboard.press('Escape');
    await page.waitForTimeout(SETTLE_MS);
    const inkStamp = await selectStamp(page, 'ink', touch, shot, 'element-tab-inked');
    assert.ok((await optionIds(page, 'inkColor')).length > 0, 'an inked stamp lost its ink colours');
    assert.equal((await optionIds(page, 'stampStyle'))[0], 'visa', 'the Visa box does not come first for an inked stamp');
    const ink = page.locator(`[data-testid="book-stamp-ink-${inkStamp.code}"]`).first();
    for (const design of ['round', 'visa']) {
      await page.getByTestId(`option-stampStyle-${design}`).click();
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await ink.getAttribute('data-stamp-style'), design, `choosing ${design} did not redraw the ink stamp`);
      await shot(`ink-${design}-chosen`);
    }
    await page.keyboard.press('Escape');

    await page.getByTestId('tray-tab-trip').click();
    const tile = page.locator('[data-tray-item="stamp"]').first();
    if ((await tile.count()) === 0) {
      console.log('stamps flow: every trip country already has a stamp, adding one is not covered');
    } else {
      const stampCount = () => page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *)[data-mode="design"] [data-element-type="stamp"]').count();
      const countBefore = await stampCount();
      await tile.click();
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await stampCount(), countBefore + 1, 'the tray did not add a stamp');
      const added = await page.locator('[data-element-type="stamp"] [data-foil-design], [data-element-type="stamp"] [data-stamp-style]').evaluateAll((nodes) => nodes.map((n) => n.dataset.foilDesign ?? n.dataset.stampStyle));
      assert.ok(added.includes('visa'), `a new stamp is not a visa box: ${added}`);
      await shot('added-visa');
    }
  } catch (error) {
    failure = error;
  }
  await undoAll(page);
  await settled(page, saves);
  await assertBookRestored(page, before);
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  await mkdir(SHOT_DIR, { recursive: true });
  const shotTo = (target, tag) => (name) => target.screenshot({ path: path.join(SHOT_DIR, `${tag}-${name}.png`) });
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await run(page, baseUrl, shotTo(page, 'desk'), false);
    return;
  }
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  try {
    await run(phone, baseUrl, shotTo(phone, 'phone'), true);
  } finally {
    await context.close();
  }
}
