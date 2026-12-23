import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
        express: path.resolve(import.meta.dirname, 'src/lib/shims/express.ts'),
        multer: path.resolve(import.meta.dirname, 'src/lib/shims/multer.ts'),
        ws: path.resolve(import.meta.dirname, 'src/lib/shims/ws.ts'),
        'node:fs': path.resolve(import.meta.dirname, 'src/lib/shims/nodeFs.ts'),
        'node:os': path.resolve(import.meta.dirname, 'src/lib/shims/nodeOs.ts'),
        'node:path': path.resolve(import.meta.dirname, 'src/lib/shims/nodePath.ts'),
        'node:crypto': path.resolve(import.meta.dirname, 'src/lib/shims/nodeCrypto.ts'),
        'node:net': path.resolve(import.meta.dirname, 'src/lib/shims/nodeNet.ts'),
        'node:dns/promises': path.resolve(import.meta.dirname, 'src/lib/shims/nodeDnsPromises.ts'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
