import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'brand/*'],
      manifest: {
        name: 'peages.fr',
        short_name: 'peages.fr',
        description: 'Payez moins cher vos péages en coupant votre trajet en plusieurs tickets.',
        lang: 'fr',
        start_url: '/',
        display: 'standalone',
        background_color: '#0E1B2C',
        theme_color: '#0E1B2C',
        icons: [
          { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        runtimeCaching: [{ urlPattern: /\/data\/.*\.json$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'tarifs' } }],
      },
    }),
  ],
  test: { environment: 'node' },
} as any)
