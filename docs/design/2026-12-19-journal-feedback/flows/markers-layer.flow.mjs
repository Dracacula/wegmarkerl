import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, settled, stableBox, waitForTurnEnd, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const SWIPE_PX = 220;
const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
const STEP_MS = 16;
const DRAG_STEPS = 14;
const DRAG_DELTA = { x: 70, y: 50 };
const MOVE_MIN_PX = 25;
const OVERHANG_CAP = 0.45;
/** Over the spine a sticky may hang further, up to half. */
const SPINE_CAP = 0.5;
const TOLERANCE_PX = 1.5;
const PERSIST_TOLERANCE_PCT = 0.5;
const MIN_HIT_PX = 44;
const MAX_TURNS = 8;
const SHOT_DIR = process.env.MARKERS_LAYER_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-markers-layer');

const STICKY = { id: 'flow-sticky', kind: 'sticky', x: 28, y: 46, w: 24, rotation: 0, tint: 'butter', text: 'Pack the good camera for the lake day' };
const RIBBON = { id: 'flow-ribbon', kind: 'ribbon', edge: 'top', offset: 62, colour: 'brass' };
const TAB = { id: 'flow-tab', kind: 'tab', edge: 'right', offset: 24, colour: 'forest', text: 'Lake days and the long drive home' };

const bookDto = (page) => page.evaluate(async () => (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json());
const putBook = (page, expectedRevision, documentJson) =>
  page.evaluate(
    async (body) => {
      const me = await (await fetch('/api/auth/me', { credentials: 'include' })).json();
      const response = await fetch('/api/atlas/journal/book', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken }, body: JSON.stringify(body) });
      return { status: response.status, dto: response.ok ? await response.json() : null };
    },
    { expectedRevision, documentJson },
  );

async function firstChapterPage(page) {
  const { trips } = await page.evaluate(async () => (await fetch('/api/atlas/journal', { credentials: 'include' })).json());
  for (const trip of trips) {
    const pages = trip.activeChapter ? JSON.parse(trip.activeChapter.documentJson).pages : [];
    if (pages.length > 0) return { tripId: trip.tripId, pageId: pages[0].id };
  }
  assert.fail('demo precondition: no trip with a journal chapter');
}

/** Mouse on a desktop, real touch events through CDP on a phone, so implicit pointer capture behaves as on a phone. */
function pointer(page, touch, cdp) {
  let clock = Date.now() / 1000;
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));
  return {
    async tap({ x, y }) {
      if (!touch) return page.mouse.click(x, y);
      await send('touchStart', x, y);
      await pause();
      await send('touchEnd', x, y);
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
const sticky = (page) => page.getByTestId('marker-sticky');

async function showMarkerPage(page, anchorPageId) {
  for (let turns = 0; turns <= MAX_TURNS; turns += 1) {
    if ((await page.getByTestId('sticky-paper').count()) > 0 && (await page.evaluate((id) => !!document.querySelector(`[data-testid="book-page"]:not([data-testid="book-parked"] *)[data-page-id="${id}"]`), anchorPageId))) return;
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
  }
  assert.fail('the fixture markers never showed up while turning');
}

const leafOf = (page) => page.locator('[data-marker-leaf]').filter({ has: sticky(page) });

async function stickyShare(page) {
  const leaf = await stableBox(leafOf(page));
  const box = await stableBox(sticky(page));
  return { leaf, box, x: ((box.x - leaf.x) / leaf.width) * 100, y: ((box.y - leaf.y) / leaf.height) * 100 };
}

async function run(page, baseUrl, shot, touch, cdp, label) {
  const input = pointer(page, touch, cdp);
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const original = await bookDto(page);
  const anchor = await firstChapterPage(page);
  const fixtureDoc = JSON.parse(original.documentJson);
  const anchored = { chapterTripId: anchor.tripId, pageId: anchor.pageId };
  fixtureDoc.markers = [{ ...STICKY, anchor: anchored }, { ...RIBBON, anchor: anchored }, { ...TAB, anchor: anchored }];
  const seeded = await putBook(page, original.revision, JSON.stringify(fixtureDoc));
  assert.equal(seeded.status, 200, `${label}: the fixture book was refused (${seeded.status})`);

  let failure;
  try {
    await page.reload();
    await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
    await showMarkerPage(page, anchor.pageId);

    for (const kind of ['ribbon', 'tab', 'sticky']) assert.equal(await page.getByTestId(`marker-${kind}`).count(), 1, `${label}: the ${kind} is not drawn`);
    const leaf = await stableBox(leafOf(page));
    for (const kind of ['ribbon', 'tab']) {
      const box = await stableBox(page.getByTestId(`marker-${kind}`));
      assert.ok(box.x + box.width > leaf.x - TOLERANCE_PX && box.x < leaf.x + leaf.width + TOLERANCE_PX, `${label}: the ${kind} is off its leaf`);
    }
    assert.equal(await sticky(page).evaluate((el) => getComputedStyle(el).pointerEvents), 'none', `${label}: markers take presses in reading mode`);
    assert.match(await sticky(page).innerText(), /camera/, `${label}: the sticky shows no text`);
    const family = await sticky(page).getByTestId('sticky-paper').evaluate((el) => getComputedStyle(el).fontFamily);
    assert.match(family, /Kalam/i, `${label}: the sticky is not set in the handwriting font`);
    await shot(`${label}-markers-reading`);

    // Turning away keeps every marker in the book; turning back shows them on their page again.
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await page.locator('[data-marker-id]').count(), 3, `${label}: markers went missing after turning away`);
    await page.keyboard.press('ArrowLeft');
    await waitForTurnEnd(page);
    await page.waitForTimeout(SETTLE_MS);
    assert.match(await sticky(page).innerText(), /camera/, `${label}: the sticky did not come back`);

    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid="design-toggle"][aria-checked="true"]').waitFor({ timeout: LIMITS.waitMs });
    await page.waitForTimeout(SETTLE_MS);

    const before = await stickyShare(page);
    const counter = await position(page);
    assert.equal(await sticky(page).evaluate((el) => getComputedStyle(el).pointerEvents), 'auto', `${label}: markers take no presses in design mode`);
    const hit = await sticky(page).locator('span[aria-hidden="true"]').last().boundingBox();
    assert.ok(hit.width >= MIN_HIT_PX - TOLERANCE_PX && hit.height >= MIN_HIT_PX - TOLERANCE_PX, `${label}: the sticky's press area is ${hit.width}x${hit.height}`);

    if (touch) {
      const from = centre(before.box);
      await input.drag(from, { x: from.x - SWIPE_PX, y: from.y });
      await waitForTurnEnd(page);
      await page.waitForTimeout(SETTLE_MS);
      assert.notEqual(await position(page), counter, `${label}: a swipe over the sticky did not turn the page`);
      assert.equal(await page.locator('[data-marker-id][data-selected]').count(), 0, `${label}: a swipe selected a marker`);
      await page.keyboard.press('ArrowLeft');
      await waitForTurnEnd(page);
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await position(page), counter, `${label}: turning back shows another page`);
    }
    await input.tap(centre(before.box));
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(await sticky(page).getAttribute('data-selected'), 'true', `${label}: a press did not select the sticky`);
    assert.equal(await page.locator('[data-marker-handle="resize"]').count(), 1, `${label}: the sticky needs exactly one resize handle`);
    assert.equal(await page.locator('[data-marker-handle="rotate"]').count(), 1, `${label}: the sticky needs a rotate handle`);
    assert.equal(await position(page), counter, `${label}: selecting the sticky turned the page`);
    await shot(`${label}-sticky-selected`);

    await input.drag(centre(before.box), { x: centre(before.box).x + DRAG_DELTA.x, y: centre(before.box).y + DRAG_DELTA.y });
    await page.waitForTimeout(SETTLE_MS);
    const moved = await stickyShare(page);
    assert.ok(Math.hypot(moved.box.x - before.box.x, moved.box.y - before.box.y) > MOVE_MIN_PX, `${label}: the sticky did not follow the drag`);
    assert.equal(await position(page), counter, `${label}: dragging the sticky turned the page`);
    assert.equal(await sticky(page).getAttribute('data-selected'), 'true', `${label}: the sticky lost its selection`);

    // A drag far past the page edge stops at the overhang cap: 45 % at an outer edge, 50 % over the spine.
    const overhangAt = async (from, towards) => {
      await input.drag(centre(from.box), { x: towards, y: centre(from.box).y });
      await page.waitForTimeout(SETTLE_MS);
      const at = await stickyShare(page);
      const past = towards < 640 ? at.leaf.x - at.box.x : at.box.x + at.box.width - (at.leaf.x + at.leaf.width);
      return { at, past, share: past / at.box.width };
    };
    let capped;
    if (touch) {
      // The phone shows one page: one of its two sides is the spine.
      const one = await overhangAt(moved, 1);
      const other = await overhangAt(one.at, 389);
      for (const edge of [one, other]) assert.ok(edge.past <= SPINE_CAP * edge.at.box.width + TOLERANCE_PX, `${label}: ${edge.past.toFixed(1)}px of a ${edge.at.box.width.toFixed(1)}px sticky hang past the page`);
      assert.ok(Math.min(one.share, other.share) <= OVERHANG_CAP + TOLERANCE_PX / one.at.box.width, `${label}: the sticky hangs more than 45 % past both sides`);
      capped = other.at;
    } else {
      const outer = await overhangAt(moved, leaf.x + leaf.width / 2 < 640 ? 1 : 1279);
      assert.ok(Math.abs(outer.past - OVERHANG_CAP * outer.at.box.width) <= TOLERANCE_PX, `${label}: the drag did not stop at the 45 % cap (${outer.past.toFixed(1)}px)`);
      capped = outer.at;
    }

    await input.drag(centre(capped.box), { x: leaf.x + leaf.width * 0.4, y: leaf.y + leaf.height * 0.4 });
    await page.waitForTimeout(SETTLE_MS);
    const placed = await stickyShare(page);
    await shot(`${label}-markers-design`);

    await settled(page, saves);
    const saved = JSON.parse((await bookDto(page)).documentJson).markers.find((marker) => marker.id === STICKY.id);
    assert.ok(Math.abs(saved.x - placed.x) < PERSIST_TOLERANCE_PCT && Math.abs(saved.y - placed.y) < PERSIST_TOLERANCE_PCT, `${label}: the saved position (${saved.x}, ${saved.y}) is not where it sits (${placed.x.toFixed(1)}, ${placed.y.toFixed(1)})`);

    // Ctrl+Z puts the whole drag back in one step.
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(SETTLE_MS);
    const undone = await stickyShare(page);
    assert.ok(Math.hypot(undone.box.x - placed.box.x, undone.box.y - placed.box.y) > MOVE_MIN_PX, `${label}: undo did not move the sticky back`);
    await page.keyboard.press('Control+Shift+z');
    await page.waitForTimeout(SETTLE_MS);

    await settled(page, saves);
    await page.reload();
    await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
    await showMarkerPage(page, anchor.pageId);
    const reloaded = await stickyShare(page);
    assert.ok(Math.abs(reloaded.x - placed.x) < PERSIST_TOLERANCE_PCT && Math.abs(reloaded.y - placed.y) < PERSIST_TOLERANCE_PCT, `${label}: the position did not survive a reload`);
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
  if (failure) throw failure;
}

export default async function ({ page, baseUrl, viewport, shot }) {
  if (viewport.width >= PHONE_MAX_WIDTH) {
    await run(page, baseUrl, shot, false, null, 'desk');
    return;
  }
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
