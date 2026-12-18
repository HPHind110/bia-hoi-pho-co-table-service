import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { fileURLToPath } from 'node:url';

const liveOnly = fileURLToPath(new URL('./src/config/liveOnly.js', import.meta.url));
export default defineConfig(({ mode }) => ({
  resolve: {
    alias: [
      ...(mode === 'development' ? [] : [{ find: '../mocks/mockBackendEngine.js', replacement: liveOnly }]),
      ...(['demo', 'development'].includes(mode) ? [] : [{ find: '../mocks/demoAccounts.js', replacement: liveOnly }]),
    ],
  },
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
}));
