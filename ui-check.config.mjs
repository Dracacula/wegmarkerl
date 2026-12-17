export default {
  baseUrl: process.env.WAYMARK_UI_URL ?? 'http://localhost:5173',
  login: 'docs/design/ui-check/login.mjs',
  routes: ['/', '/trips', '/atlas', '/settings'],
  flows: [
    'docs/design/2026-12-17-journal/open-book.mjs',
    'docs/design/2026-12-17-journal/read-mode-no-drag.mjs',
    'docs/design/2026-12-17-journal/layout-no-drift.mjs',
    'docs/design/2026-12-17-journal/design-toolbox.mjs',
  ],
  ignoreRequests: [{ url: /\/api\/auth\/me$/, status: 401 }],
};
