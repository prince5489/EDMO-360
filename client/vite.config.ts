import { loadEnv, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rootEnv = loadEnv('development', '..', 'PORT');
const serverEnv = loadEnv('development', '../server', 'PORT');
const port = process.env.PORT || serverEnv.PORT || rootEnv.PORT || '4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || `http://127.0.0.1:${port}`,
        changeOrigin: true,
      },
    },
  },
});
