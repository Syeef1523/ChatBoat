import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExpressApp } from './app.ts';
import { setupWebSocketServer } from './ws.ts';
import { ensureRtdbReady } from './store.ts';

function resolveStaticDistDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'dist'),
    path.resolve(currentDir, 'dist'),
    currentDir,
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return path.resolve(process.cwd(), 'dist');
}

async function startProductionServer() {
  void ensureRtdbReady().catch((err) => {
    console.error('Initial RTDB hydration warning:', err);
  });

  const app = createExpressApp();
  const port = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  setupWebSocketServer(httpServer);

  const distDir = resolveStaticDistDir();
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        ok: true,
        service: 'ChatBoat Backend',
        message: 'API & Bot API endpoints are running. Build frontend into dist/ to serve web UI.',
      });
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ChatBoat backend running on http://0.0.0.0:${port} (serving ${distDir})`);
  });
}

startProductionServer().catch((err) => {
  console.error('Failed to start ChatBoat backend:', err);
  process.exit(1);
});
