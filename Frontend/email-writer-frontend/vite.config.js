import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/', // screens have their own addresses, so assets load from the root
  envPrefix: 'REACT_APP_', // the variable names already set on hosting keep working
  build: { outDir: 'build' },
  server: {
    port: 3000,
    proxy: { '/api': 'http://localhost:8081' }
  },
  test: { environment: 'jsdom' }
});
