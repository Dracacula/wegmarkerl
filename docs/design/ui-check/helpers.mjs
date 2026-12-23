import { LIMITS } from '../2026-12-17-journal-book-v2/flows/book.mjs';

export const PHONE_MAX_WIDTH = 600;
export const DESKTOP_MIN_WIDTH = 1024;
export const MIN_HIT_PX = 44;
export const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';

const TOUCH_STEP_MS = 16;
const TOUCH_STEPS = 10;

export const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

export const centreOf = async (locator) => centre(await locator.boundingBox());

export async function setTheme(page, dark, settleMs = 0) {
  await page.evaluate((on) => {
    document.documentElement.classList.toggle('dark', on);
    if (on) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, dark);
  if (settleMs) await page.waitForTimeout(settleMs);
}

export async function enterDesign(page, settleMs = 0) {
  const toggle = page.getByTestId('design-toggle').first();
  if ((await toggle.getAttribute('aria-checked')) !== 'true') {
    await toggle.click();
    await page.locator('[data-testid="design-toggle"][aria-checked="true"]').waitFor({ timeout: LIMITS.waitMs });
  }
  if (settleMs) await page.waitForTimeout(settleMs);
}

export const api = (page, method, path, body) =>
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

export async function leaveDesign(page) {
  await page.getByTestId('read-toggle').click();
  await page.getByTestId('design-toggle').waitFor({ timeout: LIMITS.waitMs });
}

/** Real touch input through the browser's input pipeline, so implicit pointer capture behaves as on a phone. */
export function touchPointer(cdp) {
  let clock = Date.now() / 1000;
  /** Event timestamps follow a virtual clock, so release velocity does not depend on how fast the machine delivers CDP calls. */
  const send = (type, { x, y }) => {
    clock += TOUCH_STEP_MS / 1000;
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], timestamp: clock });
  };
  const pause = () => new Promise((resolve) => setTimeout(resolve, TOUCH_STEP_MS));
  return {
    async tap(point) {
      await send('touchStart', point);
      await pause();
      await send('touchEnd', point);
    },
    async drag(from, to) {
      await send('touchStart', from);
      for (let i = 1; i <= TOUCH_STEPS; i += 1) {
        await pause();
        await send('touchMove', { x: from.x + ((to.x - from.x) * i) / TOUCH_STEPS, y: from.y + ((to.y - from.y) * i) / TOUCH_STEPS });
      }
      await send('touchEnd', to);
    },
  };
}
