import assert from 'node:assert/strict';
import en from '../../../frontend/src/i18n/en.json' with { type: 'json' };
import de from '../../../frontend/src/i18n/de.json' with { type: 'json' };

export const JOURNAL_ROUTE = '/journal';
export const MOBILE_SIZE = Object.freeze({ width: 390, height: 844 });
export const DESKTOP_MIN_WIDTH = 1024;
export const LIMITS = Object.freeze({
  settleMs: 1200,
  turnTimeoutMs: 4000,
  maxPagesToSearch: 12,
  swipeFractionOfStage: 0.4,
  swipeSteps: 14,
  relativeTolerance: 0.01,
  toolboxMaxHeightFraction: 0.9,
  bottomSheetMinWidthFraction: 0.9,
  edgeTolerancePx: 2,
});

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OPEN_JOURNAL = new RegExp(`^(${[en, de].map((locale) => escapeRegExp(locale.journal.cover.openJournal)).join('|')})`, 'i');

export const testId = (page, id) => page.getByTestId(id).first();

export async function openJournal(page, baseUrl) {
  await page.goto(`${baseUrl}${JOURNAL_ROUTE}`);
  await testId(page, 'journal-hardcover-front').waitFor();
  await page.getByRole('button', { name: OPEN_JOURNAL }).first().click();
  await testId(page, 'journal-page-1-author').waitFor({ timeout: LIMITS.turnTimeoutMs });
}

export const isSpreadView = (viewport) => viewport.width >= DESKTOP_MIN_WIDTH;

export async function visibleElements(page) {
  return page.locator('[data-testid^="journal-element-"]').evaluateAll((nodes) => nodes
    .map((node) => {
      const rect = node.getBoundingClientRect();
      let container = node.parentElement;
      while (container && getComputedStyle(container).containerType !== 'inline-size') container = container.parentElement;
      const page = container ?? document.documentElement;
      return {
        id: node.dataset.testid,
        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        pageAspect: page.clientWidth / page.clientHeight,
        aspect: node.offsetWidth / node.offsetHeight,
        offset: { left: node.offsetLeft, top: node.offsetTop },
        relative: {
          left: node.offsetLeft / page.clientWidth,
          top: node.offsetTop / page.clientHeight,
          width: node.offsetWidth / page.clientWidth,
          height: node.offsetHeight / page.clientHeight,
        },
      };
    })
    .filter((element) => element.rect.width > 0 && element.rect.height > 0));
}

const idsOf = (elements) => elements.map((element) => element.id).sort().join(',');

export async function waitForTurn(page, before) {
  const beforeIds = idsOf(before);
  const deadline = Date.now() + LIMITS.turnTimeoutMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(LIMITS.settleMs / 4);
    const now = await visibleElements(page);
    if (idsOf(now) !== beforeIds) return now;
  }
  return null;
}

export async function turnToFirstPageWithElements(page) {
  for (let turn = 0; turn < LIMITS.maxPagesToSearch; turn += 1) {
    const elements = await visibleElements(page);
    if (elements.length > 0) return elements;
    await testId(page, 'journal-corner-next').click();
    await page.waitForTimeout(LIMITS.settleMs);
  }
  assert.fail(`no page with elements within ${LIMITS.maxPagesToSearch} page turns; seed journal content first`);
}

export function assertSameShape(before, after, context) {
  const pageDrift = Math.abs(after.pageAspect / before.pageAspect - 1);
  assert.ok(pageDrift <= LIMITS.relativeTolerance, `${context}: page aspect ratio changes from ${before.pageAspect.toFixed(3)} to ${after.pageAspect.toFixed(3)}, so elements get stretched`);
  const elementDrift = Math.abs(after.aspect / before.aspect - 1);
  assert.ok(elementDrift <= LIMITS.relativeTolerance, `${context}: ${before.id} aspect ratio changes from ${before.aspect.toFixed(2)} to ${after.aspect.toFixed(2)}`);
}

export function assertSameRelativePosition(before, after, context) {
  for (const key of ['left', 'top', 'width', 'height']) {
    const delta = Math.abs(before.relative[key] - after.relative[key]);
    assert.ok(delta <= LIMITS.relativeTolerance, `${context}: ${before.id} ${key} drifted by ${(delta * 100).toFixed(1)}% of the page`);
  }
}
