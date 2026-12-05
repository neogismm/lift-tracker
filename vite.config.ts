/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// v1.0.N: the patch number counts deploys (scripts/deploy.sh bumps it). Shown in Settings.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // A new version waits until src/update/appUpdate.ts switches to it (at launch, or after a long
      // absence), so a running page never loses its files mid-session. It registers the worker itself.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Lift Tracker',
        short_name: 'Lifts',
        description: 'Personal workout tracker',
        theme_color: '#09090b',
        background_color: '#09090b',
        display: 'standalone',
        start_url: '/',
        // PNGs rendered from public/icon.svg with headless Chromium (T8). Maskable = full-bleed background,
        // barbell scaled to 90% so it stays inside the 80% safe circle. favicon.* use a bolder variant.
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        // Firebase Hosting reserved URLs (/__/…) must reach the network, not the SPA shell.
        navigateFallbackDenylist: [/^\/__\//],
        runtimeCaching: [
          {
            // Exercise images from free-exercise-db.
            urlPattern: ({ url }) => url.hostname === 'raw.githubusercontent.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-images',
              expiration: { maxEntries: 1000, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  server: { host: true },
  build: {
    // The main chunk and the lazily loaded exercise instructions are known-large.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // Vendor chunks change rarely, so they stay cached across deploys.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    // Tests always use the local store, even when .env.local configures Supabase.
    env: { VITE_STORE: 'local' },
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
