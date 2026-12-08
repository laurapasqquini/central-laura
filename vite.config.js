import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// No GitHub Pages o app fica em /central-laura/
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  server: { host: true },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Central da Lau',
        short_name: 'Central',
        description: 'Organização pessoal e profissional: RANKEN, Gralha Azul e vida pessoal',
        theme_color: '#162834',
        background_color: '#f3f5f7',
        display: 'standalone',
        start_url: base,
        scope: base,
        lang: 'pt-BR',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        // as bibliotecas de PDF (contrato, extrato, arte) são pesadas e raras: baixam só quando usadas, e ficam guardadas depois
        globIgnores: ['**/pdf*.js', '**/pdf*.mjs', '**/vfs_fonts*.js', '**/fontkit*.js', '**/pako*.js', '**/es-*.js'],
        runtimeCaching: [{ urlPattern: /\/assets\/(pdf|vfs_fonts|fontkit|pako|es-)[^/]*\.m?js$/, handler: 'CacheFirst', options: { cacheName: 'pdf-libs', expiration: { maxEntries: 20 } } }],
        importScripts: ['push-sw.js'],
      },
    }),
  ],
});
