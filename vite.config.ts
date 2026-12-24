import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  build: {
    rolldownOptions: {
      input: ['index.html', 'about.html']
    }
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'icons/*.png'],
      manifest: {
        name: 'PixelSprint - Retro Sprint Retrospective',
        short_name: 'PixelSprint',
        description: 'Anonymous sprint retrospective board with a Windows 95 look.',
        theme_color: '#000080',
        background_color: '#008080',
        display: 'standalone',
        orientation: 'any',
        categories: ['developer', 'productivity', 'utilities'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}']
      }
    })
  ]
});
