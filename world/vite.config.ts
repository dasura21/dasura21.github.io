import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { rolldownOptions: { input: { world: 'index.html', character: 'character.html' } }, outDir: '../2047', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1800 },
  server: { port: 4173, strictPort: true },
});
