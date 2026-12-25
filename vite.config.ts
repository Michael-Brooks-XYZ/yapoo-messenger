import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const buildTimestamp = new Date().toISOString();
const buildVersion = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'yapoo-version-manifest',
      closeBundle() {
        const outDir = path.resolve(__dirname, 'dist');
        if (fs.existsSync(outDir)) {
          fs.writeFileSync(
            path.join(outDir, 'version.json'),
            JSON.stringify({ version: buildVersion, builtAt: buildTimestamp }, null, 2)
          );
        }
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(buildVersion),
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
