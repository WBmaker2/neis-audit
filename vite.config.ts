import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'NeisAudit — NEIS 생기부 마감 전 일괄 감사관',
        short_name: 'NeisAudit',
        description:
          'Zero-PII 로컬 결정론적 검산 엔진과 Gemini 3.5 Flash-Lite로 초·중·고 NEIS 생기부 초안을 마감 전 일괄 감사·교정하는 오프라인 지원 PWA 웹앱',
        theme_color: '#1E3A5F',
        background_color: '#F6F7F9',
        display: 'standalone',
        lang: 'ko',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-gemini': ['@google/genai'],
          'vendor-utils': ['jszip', 'papaparse', 'zod', 'idb', 'read-excel-file/universal-single-thread'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    include: ['src/__tests__/**/*.test.ts'],
  },
});
