import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, settled, stableBox, waitForTurnEnd, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
const STEP_MS = 16;
const DRAG_STEPS = 14;
const OVERHANG_CAP = 0.45;
const TOLERANCE_PX = 1.5;
const PERSIST_TOLERANCE_PCT = 0.6;
const MAX_TURNS = 12;
const STICKY_TEXT = 'Lake day: bring the camera';
const OUTER_SHARE = 0.35;
const SHOT_DIR = process.env.MARKERS_TOOLBOX_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-markers-toolbox');

const bookDto = (page) => page.evaluate(async () => (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json());
const putBook = (page, expectedRevision, documentJson) =>
  page.evaluate(
    async (body) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      const response = await fetch('/api/atlas/journal/book', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken }, body: JSON.stringify(body) });
      return { status: response.status };
    },
    { expectedRevision, documentJson },
  );
const storedMarkers = async (page) => JSON.parse((await bookDto(page)).documentJson).markers ?? [];

/** Real touch events through CDP on a phone, the mouse on a desktop. */
function pointer(page, touch, cdp) {
  let clock = Date.now() / 1000;
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));
  return {
    async press(locator) {
      if (touch) await locator.tap();
      else await locator.click();
      await page.waitForTimeout(SETTLE_MS);
    },
    async doubleTap({ x, y }) {
      if (!touch) return page.mouse.dblclick(x, y);
      for (let i = 0; i < 2; i += 1) {
        await send('touchStart', x, y);
        await pause();
        await send('touchEnd', x, y);
        await pause();
      }
    },
    async drag(from, to) {
      const at = (i) => ({ x: from.x + ((to.x - from.x) * i) / DRAG_STEPS, y: from.y + ((to.y - from.y) * i) / DRAG_STEPS });
      if (!touch) {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        for (let i = 1; i <= DRAG_STEPS; i += 1) await page.mouse.move(at(i).x, at(i).y);
        await page.mouse.up();
        return;
      }
      await send('touchStart', from.x, from.y);
      for (let i = 1; i <= DRAG_STEPS; i += 1) {
        await pause();
        await send('touchMove', at(i).x, at(i).y);
      }
      await send('touchEnd', to.x, to.y);
    },
  };
}

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const position = (page) => page.getByTestId('book-position').innerText();
const markerIds = (page) => page.locator('[data-marker-id]').evaluateAll((nodes) => nodes.map((n) => n.dataset.markerId));

async function toChapterPage(page) {
  for (let turns = 0; turns <= MAX_TURNS; turns += 1) {
    if ((await page.getByTestId('tray-tab-page-chapter-tab').count()) > 0 && (await page.getByTestId('tray-tab-page-markers').count()) > 0) return;
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
  }
  assert.fail('no chapter page with a tray showed up while turning');
}

async function tapAdd(page, input, kind, label) {
  const before = await markerIds(page);
  await input.press(page.getByTestId('tray-tab-page-markers'));
  await input.press(page.getByTestId(`marker-tile-${kind}`));
  const added = (await markerIds(page)).filter((id) => !before.includes(id));
  assert.equal(added.length, 1, `${label}: tapping the ${kind} tile added ${added.length} markers`);
  const node = page.locator(`[data-marker-id="${added[0]}"]`);
  assert.equal(await node.getAttribute('data-selected'), 'true', `${label}: the new ${kind} is not selected`);
  return { id: added[0], node, leaf: page.locator('[data-marker-leaf]').filter({ has: node }) };
}

async function run(page, baseUrl, shot, touch, cdp, label) {
  const input = pointer(page, touch, cdp);
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const original = await bookDto(page);
  const baseline = (JSON.parse(original.documentJson).markers ?? []).length;

  let failure;
  try {
    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid="design-toggle"][aria-checked="true"]').waitFor({ timeout: LIMITS.waitMs });
    await toChapterPage(page);
    const counter = await position(page);

    const sticky = await tapAdd(page, input, 'sticky', label);
    await shot(`${label}-markers-tab`);
    const leaf = await stableBox(sticky.leaf);
    const box = await stableBox(sticky.node);
    const share = (box.x + box.width / 2 - leaf.x) / leaf.width;
    assert.ok(share < OUTER_SHARE || share > 1 - OUTER_SHARE, `${label}: the sticky is not at an outer edge (${share.toFixed(2)})`);
    if (!touch) assert.ok(share > 1 - OUTER_SHARE, `${label}: the sticky is not on the right (outer) side of the right leaf (${share.toFixed(2)})`);
    assert.equal(await page.getByTestId('tray-tab-page-marker').getAttribute('aria-selected'), 'true', `${label}: the sticky's own tab did not lead`);
    assert.match(await page.getByTestId('tray-tab-page-marker').innerText(), /Sticky note/, `${label}: the sticky's tab is not named`);
    assert.equal(await position(page), counter, `${label}: adding turned the page`);
    await shot(`${label}-sticky-selected`);

    const desktopOnly = async () => {
      // Write on it in place.
      await sticky.node.dblclick();
      const field = page.getByTestId('marker-sticky-text');
      await field.waitFor({ timeout: LIMITS.waitMs });
      assert.equal(await position(page), counter, `${label}: double-clicking turned the page`);
      await page.keyboard.type(STICKY_TEXT);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await page.getByTestId('marker-sticky-text').count(), 0, `${label}: the text field stayed open after Enter`);
      assert.match(await sticky.node.innerText(), /camera/, `${label}: the typed text is not on the sticky`);
  
      // A tint is one undo step.
      const paper = () => sticky.node.getByTestId('sticky-paper').locator(':scope > div').first().evaluate((el) => getComputedStyle(el).backgroundColor);
      const butter = await paper();
      await input.press(page.getByTestId('marker-tint-rose'));
      assert.notEqual(await paper(), butter, `${label}: the tint did not change`);
      await page.getByTestId('design-undo').click();
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await paper(), butter, `${label}: undo did not bring the paper back`);
  
      // Drag it over the page edge: the overhang stops at the cap and the page stays.
      const here = await stableBox(sticky.node);
      const leafBox = await stableBox(sticky.leaf);
      await input.drag(centre(here), { x: 1279, y: centre(here).y });
      await page.waitForTimeout(SETTLE_MS);
      const hung = await stableBox(sticky.node);
      const overhang = hung.x + hung.width - (leafBox.x + leafBox.width);
      assert.ok(overhang > 0, `${label}: the sticky does not hang over the page edge`);
      assert.ok(overhang <= OVERHANG_CAP * hung.width + TOLERANCE_PX, `${label}: ${overhang.toFixed(1)}px of a ${hung.width.toFixed(1)}px sticky hang past the page`);
      assert.equal(await position(page), counter, `${label}: dragging turned the page`);
      await shot(`${label}-sticky-overhang`);
  
      // A ribbon and a chapter tab: the tab is on the outer edge, not the gutter.
      const ribbon = await tapAdd(page, input, 'ribbon', label);
      const tab = await tapAdd(page, input, 'tab', label);
      const tabLeaf = await stableBox(tab.leaf);
      const tabBox = await stableBox(tab.node);
      const outer = await tab.node.evaluate((el) => el.closest('[data-marker-leaf]').dataset.markerLeaf);
      const edgeGap = outer === '1' ? Math.abs(tabBox.x + tabBox.width - (tabLeaf.x + tabLeaf.width)) : Math.abs(tabBox.x - tabLeaf.x);
      assert.ok(edgeGap <= tabBox.width + TOLERANCE_PX, `${label}: the tab is ${edgeGap.toFixed(1)}px from the outer edge`);
      const onTop = await tab.node.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return hit?.closest('[data-marker-id]') === el.closest('[data-marker-id]');
      });
      assert.ok(onTop, `${label}: something (a chapter tab?) covers the new tab marker`);
      const label2 = page.getByTestId('marker-label');
      await label2.fill('Lake days');
      await label2.blur();
      await page.waitForTimeout(SETTLE_MS);
      assert.match(await tab.node.innerText(), /Lake days/, `${label}: the tab label did not show`);
      await shot(`${label}-ribbon-and-tab`);
  
      // Drag a tile onto the page.
      const beforeDrop = await markerIds(page);
      await page.getByTestId('tray-tab-page-markers').click();
      const tile = centre(await stableBox(page.getByTestId('marker-tile-sticky')));
      const target = await stableBox(page.locator('[data-marker-leaf]').first());
      await input.drag(tile, centre(target));
      await page.waitForTimeout(SETTLE_MS);
      assert.equal((await markerIds(page)).length, beforeDrop.length + 1, `${label}: dragging a tile onto the page added no marker`);
      assert.equal(await page.locator('[data-marker-ghost]').count(), 0, `${label}: the carried tile stayed behind`);
      const dropped = (await markerIds(page)).find((id) => !beforeDrop.includes(id));
      assert.equal(await page.locator(`[data-marker-id="${dropped}"]`).getAttribute('data-selected'), 'true', `${label}: the dropped marker is not selected`);
      await shot(`${label}-tile-dropped`);
  
      // The Delete key removes the selected marker.
      await page.keyboard.press('Delete');
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await page.locator(`[data-marker-id="${dropped}"]`).count(), 0, `${label}: Delete left the dropped sticky`);
  
      // Everything saved survives a reload.
      await settled(page, saves);
      const placed = (await storedMarkers(page)).find((m) => m.id === sticky.id);
      assert.equal(placed.text, STICKY_TEXT, `${label}: the sticky text was not saved`);
      await page.reload();
      await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
      for (let turns = 0; turns <= MAX_TURNS && (await page.locator('[data-marker-leaf-key]').filter({ has: page.locator(`[data-marker-id="${sticky.id}"]`) }).count()) === 0; turns += 1) {
        await page.keyboard.press('ArrowRight');
        await waitForTurnEnd(page);
        await page.waitForTimeout(SETTLE_MS);
      }
      const back = page.locator(`[data-marker-id="${sticky.id}"]`);
      assert.match(await back.innerText(), /camera/, `${label}: the text did not survive a reload`);
      const reloadedBox = await stableBox(back);
      const reloadedLeaf = await stableBox(page.locator('[data-marker-leaf]').filter({ has: back }));
      const savedX = ((reloadedBox.x - reloadedLeaf.x) / reloadedLeaf.width) * 100;
      assert.ok(Math.abs(savedX - placed.x) < PERSIST_TOLERANCE_PCT + 1, `${label}: the position did not survive a reload (${savedX.toFixed(1)} vs ${placed.x})`);
  
    };
    if (touch) {
      // Phone: a double tap writes on it, the same tray adds, the selected tab deletes.
      await input.doubleTap(centre(await stableBox(sticky.node)));
      await page.getByTestId('marker-sticky-text').waitFor({ timeout: LIMITS.waitMs });
      assert.equal(await position(page), counter, `${label}: double-tapping turned the page`);
      await page.keyboard.type(STICKY_TEXT);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(SETTLE_MS);
      assert.match(await sticky.node.innerText(), /camera/, `${label}: the typed text is not on the sticky`);
      await shot(`${label}-sticky-written`);
      await input.press(page.getByTestId('marker-delete'));
      assert.equal((await markerIds(page)).includes(sticky.id), false, `${label}: the delete button left the sticky`);
    } else {
      await desktopOnly();
    }
    await settled(page, saves);
  } catch (error) {
    failure = error;
    await mkdir(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, `${label}-failure.png`) }).catch(() => {});
  }

  // The demo book goes back exactly as the flow found it.
  await settled(page, saves).catch(() => {});
  const current = await bookDto(page);
  const restored = await putBook(page, current.revision, original.documentJson);
  if (restored.status !== 200) failure ??= new Error(`${label}: the demo book could not be restored (${restored.status})`);
  else if ((await storedMarkers(page)).length !== baseline) failure ??= new Error(`${label}: the markers were not restored`);
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) await run(page, baseUrl, shot, false, null, 'desk');
  const state = await page.context().storageState();
  const context = await page.context().browser().newContext({ storageState: state, viewport: MOBILE_SIZE, hasTouch: true, isMobile: true, locale: 'en-US' });
  const phone = await context.newPage();
  const cdp = await context.newCDPSession(phone);
  await mkdir(SHOT_DIR, { recursive: true });
  try {
    await run(phone, baseUrl, (name) => phone.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) }), true, cdp, 'phone');
  } finally {
    await context.close();
  }
}
