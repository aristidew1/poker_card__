import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/demo/',
  build: {
    outDir: '../demo',
    emptyOutDir: true,
    assetsDir: 'bundle',
    chunkSizeWarningLimit: 1800,
  },
});
