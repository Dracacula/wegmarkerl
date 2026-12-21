import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertBookRestored, bookState, LIMITS, MOBILE_SIZE, openBook, settled, turn, undoAll, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
const LANDSCAPE_SETTLE_MS = 1000;
const MIN_HIT_PX = 44;
const OVERLAP_SLACK_PX = 1;
const NARROW_DESK_SIZE = Object.freeze({ width: 480, height: 800 });
const FADE_SCROLL_PX = 4000;
const TOP_THIRD = 1 / 3;
const LANDSCAPE_SIZE = Object.freeze({ width: 844, height: 390 });
const PREFERRED_TYPES = ['note', 'quote', 'divider', 'photo', 'stamp', 'map'];
const STYLED_TYPES = [...PREFERRED_TYPES, 'gallery', 'stops', 'stats', 'ticket', 'photo-strip', 'checklist', 'location-pin'];
const SHOT_DIR = process.env.ELEMENT_TAB_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-element-tab');
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
  await page.waitForTimeout(SETTLE_MS);
}

async function candidates(page) {
  return page.locator('[data-testid="book-page"][data-mode="design"]').evaluateAll((pages, layers) =>
    pages.filter((p) => !p.closest(layers)).flatMap((p) =>
      [...p.querySelectorAll('[data-element-id]')].map((e) => {
        const b = e.getBoundingClientRect();
        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        return { id: e.dataset.elementId, type: e.dataset.elementType, x: b.x + b.width / 2, y: b.y + b.height / 2, uncovered: hit?.closest('[data-element-id]')?.dataset.elementId === e.dataset.elementId, onScreen: b.width > 0 && b.x >= 0 && b.right <= innerWidth && b.y >= 0 && b.bottom <= innerHeight };
      })), TURN_LAYERS);
}

async function findElement(page, types = PREFERRED_TYPES, exclude = null) {
  for (let step = 0; step <= LIMITS.maxTurns; step += 1) {
    const found = (await candidates(page)).filter((c) => c.uncovered && c.onScreen && c.id !== exclude && types.includes(c.type));
    found.sort((a, b) => PREFERRED_TYPES.indexOf(a.type) - PREFERRED_TYPES.indexOf(b.type));
    if (found.length > 0) return found[0];
    if (!(await turn(page, 'next'))) break;
  }
  return null;
}

const press = async (page, at, touch) => (touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));

async function enterDesign(page) {
  if ((await page.getByTestId('design-toggle').getAttribute('aria-checked')) !== 'true') {
    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid=\"design-toggle\"][aria-checked=\"true\"]').waitFor({ timeout: LIMITS.waitMs });
  }
  await page.waitForTimeout(SETTLE_MS);
}

const fadesTrailing = (mask) => /rgba\(0, 0, 0, 0\) 100%\)$/.test(mask);
const fadesLeading = (mask) => /^linear-gradient\(to right, rgba\(0, 0, 0, 0\) 0/.test(mask);

async function assertTabRowFade(page, shot, name) {
  const tabsId = 'tray';
  const row = page.getByTestId(tabsId).getByRole('tablist');
  const overflows = await row.evaluate((n) => n.scrollWidth > n.clientWidth + 1);
  assert.ok(overflows, 'the tab row does not overflow, so there is no fade to check');
  const mask = () => row.evaluate((n) => getComputedStyle(n).maskImage);
  await row.evaluate((n) => { n.scrollLeft = 0; });
  await page.waitForTimeout(SETTLE_MS);
  assert.ok(fadesTrailing(await mask()) && !fadesLeading(await mask()), `the overflowing tab row has no trailing-only fade at its start: ${await mask()}`);
  await shot(name);
  await row.evaluate((n, px) => { n.scrollLeft = px; }, FADE_SCROLL_PX);
  await page.waitForTimeout(SETTLE_MS);
  const atEnd = await mask();
  assert.ok(!fadesTrailing(atEnd) && fadesLeading(atEnd), `the tab row still fades its trailing edge after scrolling to the end: ${atEnd}`);
  await row.evaluate((n) => { n.scrollLeft = 0; });
}

async function pagePlacement(page, id) {
  return page.locator(`[data-element-id="${id}"]`).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    const p = el.closest('[data-testid="book-page"]').getBoundingClientRect();
    return { topFraction: (b.top - p.top) / p.height };
  });
}

async function assertToolbarPlacement(page, touch, shot) {
  const all = (await candidates(page)).filter((c) => c.uncovered && c.onScreen);
  const withY = [];
  for (const c of all) withY.push({ ...c, ...(await pagePlacement(page, c.id)) });
  const top = withY.filter((c) => c.topFraction < TOP_THIRD).sort((a, b) => a.topFraction - b.topFraction)[0];
  const low = withY.filter((c) => c.topFraction >= TOP_THIRD).sort((a, b) => b.topFraction - a.topFraction)[0];
  assert.ok(top, 'no element in the top third of the page to check the toolbar placement');
  assert.ok(low, 'no element below the top third of the page to check the toolbar placement');
  for (const [target, where] of [[top, 'below'], [low, 'above']]) {
    await press(page, target, touch);
    await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
    await page.waitForTimeout(SETTLE_MS);
    const box = await page.locator(`[data-element-id="${target.id}"]`).first().boundingBox();
    const tag = await page.getByTestId('item-tag').boundingBox();
    if (where === 'below') assert.ok(tag.y > box.y + box.height - 1, `the toolbar of an element at ${target.topFraction.toFixed(2)} of the page is not below it`);
    else assert.ok(tag.y + tag.height < box.y + 1, `the toolbar of an element at ${target.topFraction.toFixed(2)} of the page is not above it`);
    if (!touch) assert.equal(await page.getByTestId('item-tag').locator('b').count(), 0, 'the toolbar shows a text label on a fine pointer');
    await shot(`toolbar-${where}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(SETTLE_MS);
  }
}

const tabs = (page) => page.getByTestId('tray').getByRole('tab');
const selectedTab = (page) => page.getByTestId('tray').locator('[role=tab][aria-selected=true]').getAttribute('data-testid');

async function assertTabLeads(page, label) {
  const first = await tabs(page).first().getAttribute('data-testid');
  assert.equal(first, 'tray-tab-element', `${label}: the element tab does not lead the tab row`);
  assert.equal(await selectedTab(page), 'tray-tab-element', `${label}: the element tab is not active after pressing the item`);
  const paint = await page.evaluate(() => {
    const rule = document.querySelector('[data-testid="tray-rule"]');
    const side = document.querySelector('[data-testid="tray"][data-variant="side"]');
    return { dot: document.querySelector('[data-testid="tray-tab-element"] i')?.tagName ?? null, rule: rule ? getComputedStyle(rule).backgroundColor : side ? getComputedStyle(side).borderLeftColor : null };
  });
  assert.ok(paint.rule, `${label}: the toolbox shows no rule in the element colour`);
  assert.equal(paint.dot, null, `${label}: the element tab still carries a tint dot`);
  assert.notEqual(paint.rule, 'rgba(0, 0, 0, 0)', `${label}: the toolbox rule is transparent`);
}

async function assertTouchSizes(page, label) {
  const report = await page.evaluate(({ min, slack }) => {
    const hit = (node, scale) => {
      const r = node.getBoundingClientRect();
      const before = getComputedStyle(node, '::before');
      const ext = before.position === 'absolute' ? { w: (parseFloat(before.width) || 0) * scale, h: (parseFloat(before.height) || 0) * scale } : { w: 0, h: 0 };
      const growX = Math.max(0, (ext.w - r.width) / 2);
      const growY = Math.max(0, (ext.h - r.height) / 2);
      return { left: r.left - growX, right: r.right + growX, top: r.top - growY, bottom: r.bottom + growY, name: node.dataset.testid || node.getAttribute('aria-label') };
    };
    const scaleOf = (node) => (node.offsetWidth ? node.getBoundingClientRect().width / node.offsetWidth : 1);
    const nodes = [...document.querySelectorAll('[data-testid="item-tag"] button, [data-testid="tray"] [role=tab], [data-testid="tray-panel"] button[data-presentation]')];
    const rects = nodes.filter((n) => n.getBoundingClientRect().width > 0).map((n) => hit(n, scaleOf(n)));
    const small = rects.filter((r) => r.right - r.left < min - 0.5 || r.bottom - r.top < min - 0.5).map((r) => `${r.name} ${Math.round(r.right - r.left)}x${Math.round(r.bottom - r.top)}`);
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack) overlaps.push(`${a.name}/${b.name}`);
      }
    }
    const tag = document.querySelector('[data-testid="item-tag"]')?.getBoundingClientRect();
    return { small, overlaps, tagInside: !tag || (tag.left >= -1 && tag.right <= innerWidth + 1), count: rects.length };
  }, { min: MIN_HIT_PX, slack: OVERLAP_SLACK_PX });
  assert.ok(report.count > 0, `${label}: no touch controls found`);
  assert.deepEqual(report.small, [], `${label}: touch targets under ${MIN_HIT_PX} px`);
  assert.deepEqual(report.overlaps, [], `${label}: touch targets overlap`);
  assert.ok(report.tagInside, `${label}: the item tag runs off the screen`);
}

const NARROW_DESK = Object.freeze({ width: 700, height: 800 });
const ROW_SLACK_PX = 2;

async function optionRows(page) {
  return page.getByTestId('tray-panel').evaluate((panel) => {
    const box = panel.getBoundingClientRect();
    return [...panel.querySelectorAll('[role=group]')]
      .map((g) => ({ name: g.getAttribute('aria-label'), g, items: [...g.querySelectorAll('button[data-presentation=swatch], button[data-presentation=chip]')] }))
      .filter((o) => o.items.length > 1)
      .map((o) => {
        const rects = o.items.map((b) => b.getBoundingClientRect());
        const overlap = rects.some((a, i) => rects.some((b, j) => j > i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
        const rows = new Set(rects.map((r) => Math.round(r.top / 2))).size;
        return { name: o.name, sameRow: Math.max(...rects.map((r) => r.top)) - Math.min(...rects.map((r) => r.top)) <= 2, rows, overlap, clipped: rects.some((r) => r.left < box.left - 1 || r.right > box.right + 1), count: rects.length };
      });
  });
}

async function assertOptionRows(page, label) {
  const wide = await optionRows(page);
  for (const o of wide) assert.ok(o.sameRow, `${label}: the ${o.name} choices wrap although the toolbox is wide (${o.rows} rows)`);
  const size = page.viewportSize();
  await page.setViewportSize(NARROW_DESK);
  await page.waitForTimeout(SETTLE_MS);
  const narrow = await optionRows(page);
  await page.setViewportSize(size);
  await page.waitForTimeout(SETTLE_MS);
  for (const o of narrow) {
    assert.ok(!o.clipped, `${label}: the ${o.name} group is clipped at ${NARROW_DESK.width} px`);
    assert.ok(!o.overlap, `${label}: the ${o.name} choices overlap at ${NARROW_DESK.width} px`);
  }
  return wide.length;
}

async function run(page, baseUrl, shot, touch) {
  await openBook(page, baseUrl);
  const before = await bookState(page);
  const saves = watchSaves(page);
  let failure;
  try {
    await enterDesign(page);
    const target = await findElement(page);
    assert.ok(target, 'no uncovered note, quote, divider, photo, stamp or map on screen to select');
    await page.getByTestId('tray-tab-memories').click();
    assert.equal(await page.getByTestId('tray-tab-element').count(), 0, 'the element tab shows without a selection');

    const trayHeight = async () => (await page.getByTestId('tray').boundingBox()).height;
    const heightBefore = await trayHeight();
    await press(page, target, touch);
    await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
    await page.getByTestId('tray-tab-element').waitFor({ timeout: LIMITS.waitMs });
    await page.waitForTimeout(SETTLE_MS);
    assert.ok(Math.abs((await trayHeight()) - heightBefore) <= OVERLAP_SLACK_PX, 'selecting an item resized the toolbox, which would move the book');
    assert.equal(await page.getByTestId('item-style').count(), 0, 'the tag still has the style button');
    const tagRows = await page.getByTestId('item-tag').evaluate((tag) => new Set([...tag.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().top))).size);
    assert.equal(tagRows, 1, `the item tag wraps onto ${tagRows} rows although the page has room for one`);
    await assertTabLeads(page, target.type);
    if (touch) await assertTouchSizes(page, target.type);
    await shot(touch ? 'phone-sheet' : 'desk-light');
    if (!touch) {
      let checked = await assertOptionRows(page, target.type);
      for (const type of ['stamp', 'note']) {
        if (type === target.type) continue;
        const pick = await findElement(page, [type], target.id);
        if (!pick) continue;
        await press(page, pick, false);
        await page.waitForTimeout(SETTLE_MS);
        checked += await assertOptionRows(page, type);
        await shot(`desk-${type}-options`);
      }
      assert.ok(checked > 0, 'no swatch or chip group on any selected element to check');
      await press(page, target, false);
      await page.waitForTimeout(SETTLE_MS);
    }
    await assertToolbarPlacement(page, touch, shot);
    await press(page, target, touch);
    await page.waitForTimeout(SETTLE_MS);

    const element = page.locator(`[data-element-id="${target.id}"]`).first();
    const designBefore = await element.evaluate((n) => n.outerHTML);
    const tile = page.locator('[data-testid="tray-panel"] [data-presentation="tile"][aria-pressed="false"]').first();
    await tile.waitFor({ timeout: LIMITS.waitMs });
    const tileId = await tile.getAttribute('data-testid');
    await tile.click();
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await page.getByTestId(tileId).getAttribute('aria-pressed'), 'true', `${tileId} is not pressed after the click`);
    assert.notEqual(await element.evaluate((n) => n.outerHTML), designBefore, `${tileId} did not change the rendered ${target.type}`);
    if (touch) await page.getByTestId('tray-handle').click();
    if (touch) await shot('phone-sheet-expanded');
    if (touch) await page.getByTestId('tray-handle').click();
    await page.getByTestId('design-undo').click();
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await page.getByTestId(tileId).getAttribute('aria-pressed'), 'false', 'undo did not restore the previous design tile');
    assert.equal(await element.evaluate((n) => n.outerHTML), designBefore, 'undo did not restore the rendered design');

    if (!touch) {
      await setTheme(page, true);
      await shot('desk-dark');
      await setTheme(page, false);
    }

    await page.getByTestId('tray-tab-decor').click();
    assert.equal(await selectedTab(page), 'tray-tab-decor', 'a group tab did not take over from the element tab');
    assert.equal(await page.getByTestId('tray-tab-element').count(), 1, 'the element tab vanished while a group tab is active');
    await page.getByTestId('tray-tab-memories').click();
    const other = await findElement(page, STYLED_TYPES, target.id);
    assert.ok(other, 'no second styled element on screen to press');
    await press(page, other, touch);
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await selectedTab(page), 'tray-tab-element', 'pressing another item did not reactivate the element tab');

    if (touch) await assertTabRowFade(page, shot, 'phone-tabs-fade');
    else {
      const wide = page.viewportSize();
      await page.setViewportSize(NARROW_DESK_SIZE);
      await page.waitForTimeout(SETTLE_MS);
      await assertTabRowFade(page, shot, 'desk-narrow-tabs-fade');
      await page.setViewportSize(wide);
      await page.waitForTimeout(SETTLE_MS);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await page.getByTestId('tray-tab-element').count(), 0, 'deselecting left the element tab');
    assert.equal(await selectedTab(page), 'tray-tab-memories', 'deselecting did not return to the previous tab');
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
  const target = await findElement(phone);
  assert.ok(target, 'landscape: no element to select');
  await press(phone, target, true);
  await phone.getByTestId('tray-tab-element').waitFor({ timeout: LIMITS.waitMs });
  await phone.waitForTimeout(SETTLE_MS);
  assert.equal(await phone.getByTestId('tray').getAttribute('data-variant'), 'side', 'landscape: the toolbox is not the side column');
  await assertTabLeads(phone, 'landscape');
  await assertTouchSizes(phone, 'landscape');
  await shot('landscape-side');
  await phone.keyboard.press('Escape');
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await run(page, baseUrl, shot, false);
    return;
  }
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  await mkdir(SHOT_DIR, { recursive: true });
  const shotPhone = (name) => phone.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
  try {
    await run(phone, baseUrl, shotPhone, true);
    await landscape(phone, shotPhone);
  } finally {
    await context.close();
  }
}
