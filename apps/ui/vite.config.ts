import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

function loadRootEnv(): Record<string, string> {
  const envPath = path.resolve(__dirname, '../../.env');
  const values: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return values;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    values[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
  }
  return values;
}

const fileEnv = loadRootEnv();
const UI_PORT = Number(process.env.UI_PORT || fileEnv.UI_PORT || 3000);
const SERVER_PORT = Number(process.env.PORT || fileEnv.PORT || 3456);
const LOG_LIMIT = Number(process.env.VITE_LOG_LIMIT || process.env.LOG_LIMIT || fileEnv.LOG_LIMIT || 300);

export default defineConfig({
  define: {
    'import.meta.env.VITE_LOG_LIMIT': JSON.stringify(String(LOG_LIMIT)),
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  publicDir: false,
  server: {
    port: UI_PORT,
    proxy: {
      '/api': {
        target: `http://localhost:${SERVER_PORT}`,
        changeOrigin: true,
      },
      '/health': {
        target: `http://localhost:${SERVER_PORT}`,
        changeOrigin: true,
      },
      '/ws': {
        target: `ws://localhost:${SERVER_PORT}`,
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'terser',
  },
});
