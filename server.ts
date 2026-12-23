import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createExpressApp } from './server/app.ts';
import { setupWebSocketServer } from './server/ws.ts';
import { ensureRtdbReady } from './server/store.ts';

async function startServer() {
  void ensureRtdbReady().catch((err) => {
    console.error('Initial RTDB hydration warning:', err);
  });

  const app = createExpressApp();
  const port = Number(process.env.PORT || 3000);

  const httpServer = http.createServer(app);
  setupWebSocketServer(httpServer);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ChatBoat server running on http://localhost:${port} (bound to 0.0.0.0:${port})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ChatBoat server:', err);
  process.exit(1);
});
