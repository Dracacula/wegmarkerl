import en from '../../../frontend/src/i18n/en.json' with { type: 'json' };

const SIGN_IN_TIMEOUT_MS = 15000;
const LOGIN_ENDPOINT = '/api/auth/login';

async function expectSignInPage(page) {
  try {
    await page.getByRole('heading', { name: en.auth.loginTitle }).waitFor({ state: 'visible', timeout: SIGN_IN_TIMEOUT_MS });
  } catch {
    throw new Error('sign-in page not shown; a fresh instance needs its admin account set up first');
  }
}

async function submitAndConfirm(page) {
  const loginResponse = page.waitForResponse(
    (response) => response.url().endsWith(LOGIN_ENDPOINT) && response.request().method() === 'POST',
    { timeout: SIGN_IN_TIMEOUT_MS },
  );
  await page.getByLabel(en.auth.password, { exact: true }).press('Enter');
  const response = await loginResponse.catch(() => null);
  if (!response) throw new Error(`no sign-in request within ${SIGN_IN_TIMEOUT_MS / 1000}s; the form was not submitted (password too short or a field invalid?)`);
  if (!response.ok()) throw new Error(`sign-in rejected (HTTP ${response.status()}); check WAYMARK_UI_EMAIL/WAYMARK_UI_PASSWORD`);
  await page.getByRole('heading', { name: en.auth.loginTitle }).waitFor({ state: 'detached', timeout: SIGN_IN_TIMEOUT_MS });
}

export default async function ({ page, baseUrl }) {
  const email = process.env.WAYMARK_UI_EMAIL;
  const password = process.env.WAYMARK_UI_PASSWORD;
  if (!email || !password) throw new Error('missing WAYMARK_UI_EMAIL/WAYMARK_UI_PASSWORD');
  await page.goto(baseUrl);
  await expectSignInPage(page);
  await page.getByLabel(en.auth.email).fill(email);
  await page.getByLabel(en.auth.password, { exact: true }).fill(password);
  await submitAndConfirm(page);
}
