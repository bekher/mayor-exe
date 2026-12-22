import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

// The Node server serves dist/. Every page starts the same desktop, and its address
// decides what is open.
export default defineConfig({
  root: path('./web'),
  plugins: [react()],
  build: {
    outDir: path('./dist'),
    emptyOutDir: true,
    // Three.js is only fetched when the optional 3D district opens.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        city: path('./web/index.html'),
        desk: path('./web/desk.html'),
        district: path('./web/district.html'),
      },
    },
  },
  test: {
    root: path('.'),
    include: ['shared/**/*.test.ts', 'web/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
  },
});
