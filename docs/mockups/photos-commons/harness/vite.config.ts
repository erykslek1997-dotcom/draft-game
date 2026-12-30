// Dev-only: the real card components with candidate photos in place of the game's headshots.
// Run from the repo root: npx vite --config docs/mockups/photos-commons/harness/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { compactJson } from '../../../../compactJson.ts';

const here = import.meta.dirname;
const root = resolve(here, '../../../..');
export default defineConfig({
  root,
  base: '/',
  cacheDir: resolve(root, 'node_modules/.vite-photos'),
  plugins: [
    {
      name: 'candidate-headshots',
      enforce: 'pre',
      resolveId(id, from) {
        if (/\/headshots$/.test(id) && from && !from.includes('photos-commons')) return resolve(here, 'headshots.ts');
      },
    },
    react(),
    compactJson(null),
  ],
  server: { port: 5199 },
});
