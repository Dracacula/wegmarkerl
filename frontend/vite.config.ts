import { fileURLToPath } from 'node:url';
import { loadEnv, searchForWorkspaceRoot } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const sharedDir = fileURLToPath(new URL('../shared', import.meta.url));

export default defineConfig(({ mode }) => {
  // APP_VERSION is passed in by the Docker build (release tag, e.g. 2026.12.13.1).
  const appVersion = loadEnv(mode, '.', 'APP_').APP_VERSION?.trim() || 'dev';
  return {
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    resolve: {
      // Root-relative replacement: Vite resolves `/src/...` against the project root.
      // (fileURLToPath(new URL('./src', import.meta.url)) would need @types/node, which is not installed.)
      alias: {
        '@': '/src',
        // Repo-root catalog and fixtures shared with the backend; sits outside the Vite root.
        '@shared': sharedDir,
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        // Registered from src/lib/pwaUpdate.ts so we can actively poll for updates
        // and prompt the user before reloading (never clobbering unsaved edits).
        injectRegister: false,
        useCredentials: true,
        includeAssets: [
          'theme-init.js',
          'favicon.ico',
          'favicon.svg',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'google-maps-logo-light-outline.svg',
          'google-maps-logo-dark-outline.svg',
        ],
        manifest: {
          id: '/',
          name: 'Wegmarkerl - Travel Planner',
          short_name: 'Wegmarkerl',
          description: 'Self-hosted travel planner with Alpine Atlas map & day timeline',
          theme_color: '#1B5E4B',
          background_color: '#F6F8F7',
          display: 'standalone',
          orientation: 'any',
          categories: ['travel', 'navigation'],
          scope: '/',
          start_url: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/favicon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          // Prompted update flow: new service worker waits until the user confirms reload.
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/.*tile\.openstreetmap\.org\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'wegmarkerl-osm-tiles',
                expiration: {
                  maxEntries: 400,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
              },
            },
          ],
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            maplibre: ['maplibre-gl'],
          },
        },
      },
    },
    server: {
      port: 5173,
      fs: { allow: [searchForWorkspaceRoot(process.cwd()), sharedDir] },
      proxy: {
        '/api': {
          target: 'http://localhost:8080',
          changeOrigin: true,
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test-setup.ts'],
      css: false,
    },
  };
});
