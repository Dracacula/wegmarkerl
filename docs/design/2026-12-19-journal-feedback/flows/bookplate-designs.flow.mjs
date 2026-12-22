import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, settled, stableBox, waitForTurnEnd, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
/** Below every plate and clear of the edge-tap strips, which turn the page on a phone. */
const EMPTY_PAPER_Y = 0.88;
const SETTLE_MS = 300;
const SAVE_WAIT_MS = 4000;
const DRAG_STEPS = 12;
const STEP_MS = 16;
const DRAG_DELTA = { x: 60, y: 50 };
const DRAG_MIN_PX = 20;
const NOTE_TEXT = 'If found, please return to Graz';
const NOTE_DESIGNS = ['luggage-tag', 'library-card'];
const SHOT_DIR = process.env.BOOKPLATE_DESIGNS_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-bookplate-designs');

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
  await page.waitForTimeout(SETTLE_MS);
}

const savedPlate = (page) =>
  page.evaluate(async () => {
    const dto = await (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json();
    const { design, note, decor } = JSON.parse(dto.documentJson).bookplate;
    return { design, note: note ?? null, decor: decor.length };
  });

/** Mouse on a desktop, real touch events through CDP on a phone, so implicit pointer capture behaves as on a phone. */
function pointer(page, touch, cdp) {
  let clock = Date.now() / 1000;
  const send = (type, x, y) => {
    clock += STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, STEP_MS));
  return {
    async tap(x, y) {
      if (!touch) return page.mouse.click(x, y);
      await send('touchStart', x, y);
      await pause();
      await send('touchEnd', x, y);
    },
    async drag(from, to) {
      if (!touch) {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        for (let i = 1; i <= DRAG_STEPS; i += 1) await page.mouse.move(from.x + ((to.x - from.x) * i) / DRAG_STEPS, from.y + ((to.y - from.y) * i) / DRAG_STEPS);
        await page.mouse.up();
        return;
      }
      await send('touchStart', from.x, from.y);
      for (let i = 1; i <= DRAG_STEPS; i += 1) {
        await pause();
        await send('touchMove', from.x + ((to.x - from.x) * i) / DRAG_STEPS, from.y + ((to.y - from.y) * i) / DRAG_STEPS);
      }
      await send('touchEnd', to.x, to.y);
    },
  };
}

const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

async function press(page, input, locator) {
  const box = await locator.boundingBox();
  assert.ok(box, 'nothing to press');
  await input.tap(centre(box).x, centre(box).y);
  await page.waitForTimeout(SETTLE_MS);
}

async function shots(page, shot, label) {
  await shot(`${label}-light`);
  await setTheme(page, true);
  await shot(`${label}-dark`);
  await setTheme(page, false);
}

async function openInsideCover(page) {
  if (await page.getByTestId('book-endpaper').isVisible()) return;
  await page.keyboard.press('ArrowRight');
  await waitForTurnEnd(page);
  await page.getByTestId('book-endpaper').waitFor({ timeout: LIMITS.waitMs });
}

const stickersOnPlate = (page) => page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *):has([data-testid="book-endpaper"]) [data-element-type="sticker"]');

async function typeNote(page, text) {
  const note = page.getByTestId('book-bookplate-note');
  await note.click();
  await page.keyboard.press('Control+A');
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(SETTLE_MS);
}

async function run(page, baseUrl, shot, touch, cdp, label) {
  const input = pointer(page, touch, cdp);
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const before = await savedPlate(page);
  let failure;
  try {
    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid="design-toggle"][aria-checked="true"]').waitFor({ timeout: LIMITS.waitMs });
    await openInsideCover(page);
    await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });

    const plate = page.getByTestId('book-bookplate');
    await press(page, input, page.getByTestId('tray-tab-page-bookplate'));
    assert.equal(await page.getByTestId('tray-tab-page-bookplate').getAttribute('aria-selected'), 'true', `${label}: the Bookplate tab did not open`);
    assert.equal(await plate.getAttribute('data-design'), 'ex-libris', `${label}: the demo book does not start on the ex libris`);
    await shots(page, shot, `${label}-ex-libris`);

    for (const design of NOTE_DESIGNS) {
      await press(page, input, page.getByTestId(`bookplate-design-${design}`));
      assert.equal(await plate.getAttribute('data-design'), design, `${label}: ${design} did not draw`);
      assert.equal(await page.getByTestId(`bookplate-design-${design}`).getAttribute('aria-pressed'), 'true');
      assert.equal(await page.getByTestId('book-bookplate-note').count(), 1, `${label}: ${design} offers no note field`);
      const box = await plate.boundingBox();
      const page_ = await page.locator('[data-testid="book-page"]:not([data-testid="book-parked"] *):has([data-testid="book-endpaper"])').boundingBox();
      assert.ok(box.x >= page_.x - 1 && box.x + box.width <= page_.x + page_.width + 1, `${label}: ${design} runs past the page sides`);
      await shots(page, shot, `${label}-${design}-empty`);
    }

    await press(page, input, page.getByTestId('bookplate-design-luggage-tag'));
    await typeNote(page, NOTE_TEXT);
    assert.equal(await page.getByTestId('book-bookplate-note').innerText(), NOTE_TEXT, `${label}: the note did not take`);
    await shots(page, shot, `${label}-luggage-tag-note`);
    await press(page, input, page.getByTestId('bookplate-design-library-card'));
    assert.equal(await page.getByTestId('book-bookplate-note').innerText(), NOTE_TEXT, `${label}: the note was lost on a design switch`);
    await shots(page, shot, `${label}-library-card-note`);

    await press(page, input, page.getByTestId('bookplate-design-ex-libris'));
    assert.equal(await page.getByTestId('book-bookplate-note').count(), 0, `${label}: the ex libris shows a note`);
    await press(page, input, page.getByTestId('bookplate-design-library-card'));

    // A sticker from the tray lands on the bookplate page once that page has been pressed, and can be dragged.
    const endpaper = await page.getByTestId('book-endpaper').boundingBox();
    await input.tap(endpaper.x + endpaper.width / 2, endpaper.y + endpaper.height * EMPTY_PAPER_Y);
    await page.waitForTimeout(SETTLE_MS);
    await press(page, input, page.getByTestId('tray-tab-decor'));
    await press(page, input, page.getByTestId(/^tray-item-sticker-/).first());
    await stickersOnPlate(page).first().waitFor({ timeout: LIMITS.waitMs });
    assert.equal(await stickersOnPlate(page).count(), 1, `${label}: the sticker did not land on the bookplate page`);
    const start = await stickersOnPlate(page).first().boundingBox();
    await input.tap(centre(start).x, centre(start).y);
    await page.waitForTimeout(SETTLE_MS);
    await input.drag(centre(start), { x: centre(start).x + DRAG_DELTA.x, y: centre(start).y + DRAG_DELTA.y });
    await page.waitForTimeout(SETTLE_MS);
    const end = await stickersOnPlate(page).first().boundingBox();
    assert.ok(Math.hypot(end.x - start.x, end.y - start.y) > DRAG_MIN_PX, `${label}: the sticker did not follow the drag`);
    await shots(page, shot, `${label}-library-card-decor`);

    await settled(page, saves);
    const saved = await savedPlate(page);
    assert.deepEqual(saved, { design: 'library-card', note: NOTE_TEXT, decor: 1 }, `${label}: the bookplate was not saved`);

    await page.reload();
    await page.getByTestId('book').waitFor({ timeout: LIMITS.waitMs });
    await openInsideCover(page);
    assert.equal(await page.getByTestId('book-bookplate').getAttribute('data-design'), 'library-card', `${label}: the design did not survive a reload`);
    assert.equal(await page.getByTestId('book-bookplate-note').innerText(), NOTE_TEXT, `${label}: the note did not survive a reload`);
    assert.equal(await stickersOnPlate(page).count(), 1, `${label}: the decor did not survive a reload`);
    await shots(page, shot, `${label}-reloaded`);
  } catch (error) {
    failure = error;
    await mkdir(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, `${label}-failure.png`) }).catch(() => {});
  }

  // Put the demo book back through the UI: a reload has emptied the undo history.
  try {
    if ((await page.locator('[data-testid="design-toggle"][aria-checked="true"]').count()) === 0) await page.getByTestId('design-toggle').click();
    await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
    if ((await page.getByTestId('book-endpaper').count()) === 0) await openInsideCover(page);
    if ((await stickersOnPlate(page).count()) > 0) {
      const box = await stableBox(stickersOnPlate(page).first());
      await input.tap(centre(box).x, centre(box).y);
      await page.getByTestId('item-tag').waitFor({ timeout: LIMITS.waitMs });
      await page.keyboard.press('Delete');
    }
    await press(page, input, page.getByTestId('tray-tab-page-bookplate'));
    if ((await page.getByTestId('book-bookplate-note').count()) > 0) await typeNote(page, '');
    await press(page, input, page.getByTestId(`bookplate-design-${before.design}`));
  } catch (error) {
    failure ??= error;
  }
  await settled(page, saves);
  const after = await savedPlate(page);
  if (!failure) assert.deepEqual(after, before, `${label}: the bookplate was not restored`);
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
