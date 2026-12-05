import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

const _base = process.env.VITE_BASE ?? '/'

// https://vite.dev/config/
export default defineConfig({
  base: _base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'inline',
      manifest: {
        name: 'TabiHiroi',
        short_name: 'TabiHiroi',
        description: 'Eat your way through Paris, one table at a time.',
        lang: 'en',
        start_url: _base,
        scope: _base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#FFF8F6',
        theme_color: '#FFF8F6',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico}'],
        navigateFallback: `${_base}index.html`,
        navigateFallbackDenylist : [ /\/map\//, /\.pmtiles$/ ],
        // CacheFirst route for the Paris PMTiles extract. The
        // workbox-range-requests plugin is intentionally not imported here
        // because workbox-core references `self` which breaks vitest config
        // loading. Range request support can be added to the generated SW
        // separately if needed.
        runtimeCaching: [
          {
            urlPattern: /^https?:\/\/.*\/map\/japan\.pmtiles/,
            handler: 'CacheFirst',
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
  },
})
