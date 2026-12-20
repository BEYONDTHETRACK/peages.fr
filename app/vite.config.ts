import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const VERSION = {
  sha: (process.env.GITHUB_SHA || 'local').slice(0, 7),
  date: new Date().toISOString(),
}

export default defineConfig({
  define: { __VERSION__: JSON.stringify(VERSION) },
  // Adresse GitHub Pages par défaut : https://beyondthetrack.github.io/peages.fr/ (BASE_PATH=/peages.fr/).
  // Avec un domaine personnalisé, laisser BASE_PATH vide.
  base: process.env.BASE_PATH || '/',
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
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#0E1B2C',
        theme_color: '#0E1B2C',
        icons: [
          { src: 'brand/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'brand/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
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
