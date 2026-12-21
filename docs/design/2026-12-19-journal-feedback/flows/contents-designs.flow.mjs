import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIMITS, MOBILE_SIZE, openBook, settled, undoAll, waitForTurnEnd, watchSaves } from '../../2026-12-17-journal-book-v2/flows/book.mjs';

const PHONE_MAX_WIDTH = 600;
const SETTLE_MS = 300;
const DESIGNS = ['ledger', 'route', 'index'];
const SHOT_DIR = process.env.CONTENTS_DESIGNS_SHOT_DIR ?? path.join(tmpdir(), 'ui-check-contents-designs');

async function setTheme(page, dark) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
  await page.waitForTimeout(SETTLE_MS);
}

const contentsLook = (page) =>
  page.evaluate(async () => {
    const dto = await (await fetch('/api/atlas/journal/book', { credentials: 'include' })).json();
    const { design, days } = JSON.parse(dto.documentJson).contents;
    return { design, days: days ?? null };
  });

async function openContents(page, touch) {
  await page.keyboard.press('ArrowRight');
  await waitForTurnEnd(page);
  if (touch) {
    await page.keyboard.press('ArrowRight');
    await waitForTurnEnd(page);
  }
  await page.getByTestId('book-contents').waitFor({ timeout: LIMITS.waitMs });
}

async function press(locator, touch) {
  if (touch) await locator.tap();
  else await locator.click();
  await locator.page().waitForTimeout(SETTLE_MS);
}

const listed = (page) => page.getByTestId('contents-list');
const count = (page, id) => page.getByTestId(id).count();

async function assertFits(page, label) {
  const report = await page.evaluate(() => {
    const list = document.querySelector('[data-testid="contents-list"]').getBoundingClientRect();
    const rows = [...document.querySelectorAll('[data-testid="contents-list"] li')].map((n) => n.getBoundingClientRect()).filter((r) => r.height > 0);
    const spill = rows.filter((r) => r.bottom > list.bottom + 1).length;
    const leaders = [...document.querySelectorAll('[data-testid="contents-row"] i[aria-hidden]')].map((n) => n.offsetWidth);
    const folios = [...document.querySelectorAll('[data-testid="contents-page-number"]')].filter((n) => n.getBoundingClientRect().width > 0).length;
    return { spill, leaders, folios };
  });
  assert.equal(report.spill, 0, `${label}: rows run past the page`);
  if (!label.endsWith('route') && !label.includes(' route ')) assert.ok(report.folios > 0, `${label}: no folio shows`);
  return report;
}

async function shots(page, shot, label) {
  await shot(`${label}-light`);
  await setTheme(page, true);
  await shot(`${label}-dark`);
  await setTheme(page, false);
}

async function run(page, baseUrl, shot, touch, label) {
  await openBook(page, baseUrl);
  const saves = watchSaves(page);
  const before = await contentsLook(page);
  let failure;
  try {
    await page.getByTestId('design-toggle').click();
    await page.locator('[data-testid="design-toggle"][aria-checked="true"]').waitFor({ timeout: LIMITS.waitMs });
    await openContents(page, touch);
    await page.getByTestId('tray').waitFor({ timeout: LIMITS.waitMs });
    await page.getByTestId('contents-list').waitFor({ timeout: LIMITS.waitMs });
    const tab = page.getByTestId('tray-tab-page-contents');
    assert.equal(await tab.getAttribute('aria-selected'), 'true', `${label}: the Contents tab is not open on the contents page`);
    assert.equal(await listed(page).getAttribute('data-design'), 'ledger', `${label}: the demo book does not start on the ledger`);

    const ledger = await assertFits(page, `${label} ledger`);
    for (const width of ledger.leaders) assert.ok(width >= 36, `${label}: a ledger leader shrank to ${width} px`);
    const onChapter = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="contents-row"]')].filter((row) => {
        const clone = row.cloneNode(true);
        clone.querySelectorAll('[data-testid="contents-day"]').forEach((n) => n.remove());
        return /Today|Heute/.test(clone.textContent ?? '');
      }).length,
    );
    assert.equal(onChapter, 0, `${label}: Today sits on a chapter row`);
    await shots(page, shot, `${label}-ledger`);

    for (const design of DESIGNS.slice(1)) {
      await press(page.getByTestId(`contents-design-${design}`), touch);
      assert.equal(await listed(page).getAttribute('data-design'), design, `${label}: ${design} did not draw`);
      assert.equal(await page.getByTestId(`contents-design-${design}`).getAttribute('aria-pressed'), 'true');
      await assertFits(page, `${label} ${design}`);
      if (design === 'route') {
        assert.ok((await count(page, 'route-waypoint')) > 0, `${label}: the route has no waypoints`);
        assert.equal(await count(page, 'route-line'), 1, `${label}: the route has no travel line`);
      } else {
        assert.ok((await count(page, 'index-key')) > 0, `${label}: the index has no colour key`);
      }
      await shots(page, shot, `${label}-${design}`);
    }

    await press(page.getByTestId('contents-design-ledger'), touch);
    await press(page.getByTestId('contents-days-none'), touch);
    assert.equal(await count(page, 'contents-day'), 0, `${label}: Days none still lists days`);
    await shot(`${label}-ledger-days-none`);

    for (const design of ['ledger', 'route']) {
      await press(page.getByTestId(`contents-design-${design}`), touch);
      await press(page.getByTestId('contents-days-all'), touch);
      assert.ok((await count(page, 'contents-day')) > 0, `${label}: ${design} lists no days with Days all`);
      await assertFits(page, `${label} ${design} all`);
      await shots(page, shot, `${label}-${design}-days-all`);
    }

    await press(page.getByTestId('contents-design-index'), touch);
    assert.equal(await count(page, 'contents-day'), 0, `${label}: the index lists day rows`);
    await shot(`${label}-index-days-all`);

    // "+N more" opens the chapter it belongs to, the way the chapter row does.
    await press(page.getByTestId('contents-design-ledger'), touch);
    const more = page.getByTestId('contents-more-days').first();
    if ((await more.count()) > 0) {
      assert.match(await more.innerText(), /^\+\d+ more$|^\+\d+ weitere$/, `${label}: "+N more" reads wrong`);
      await press(more.getByRole('button'), touch);
      await waitForTurnEnd(page);
      await page.waitForTimeout(SETTLE_MS);
      assert.equal(await page.locator('[data-testid="book-contents"]:visible').count(), 0, `${label}: "+N more" did not leave the contents page`);
    } else {
      console.log(`${label}: no chapter has more days than the page fits; "+N more" was not exercised`);
    }
  } catch (error) {
    failure = error;
  }
  await undoAll(page);
  await settled(page, saves);
  const after = await contentsLook(page);
  if (!failure) assert.deepEqual(after, before, `${label}: the contents look was not restored`);
  if (failure) throw failure;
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
  try {
    await run(phone, baseUrl, (name) => phone.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) }), true, 'phone');
  } finally {
    await context.close();
  }
}
