export default {
  baseUrl: process.env.WAYMARK_UI_URL ?? 'http://localhost:5173',
  login: 'docs/design/ui-check/login.mjs',
  routes: ['/', '/trips', '/atlas', '/settings'],
  flows: [
    'docs/design/2026-12-17-journal-book-v2/flows/ratio-and-drift.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/turn-opaque.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/front-matter.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/cross-page-drag.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/tray.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/add-delete-page.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/cover-contents-persist.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/shared-viewer.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/long-text.mjs',
    'docs/design/2026-12-17-journal-book-v2/flows/header-fold.mjs',
    'docs/design/2026-12-18-journal-share-settings/flow.mjs',
  ],
  ignoreRequests: [{ url: /\/api\/auth\/me$/, status: 401 }],
};
