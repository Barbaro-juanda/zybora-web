import { defineConfig } from 'vite';

/* base relativa: el resultado de `npm run build` funciona desde cualquier carpeta o con `npx serve dist`, sin internet */
export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/zybora-web/' : './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  server: { host: true, port: 5173 },
});
