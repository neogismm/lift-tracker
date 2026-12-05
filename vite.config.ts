/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Lift Tracker',
        short_name: 'Lifts',
        description: 'Personal workout tracker',
        theme_color: '#09090b',
        background_color: '#09090b',
        display: 'standalone',
        start_url: '/',
        // T8 adds PNG icons (192, 512, maskable) + apple-touch-icon.
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        // Firebase reserved URLs (/__/auth/handler for sign-in) must reach the network, not the SPA shell.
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
  test: {
    environment: 'node',
    // Tests always use the local store, even when .env.local configures Firebase.
    env: { VITE_STORE: 'local' },
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
