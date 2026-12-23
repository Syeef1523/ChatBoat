import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { attachAuth } from './middleware.ts';
import { createApiRouter } from './routes.ts';
import { ensureRtdbReady, syncLatestFromRtdbIfStale } from './store.ts';
import { createBotApiMiddleware } from './bots.ts';
import { emitToUser, emitToUsers } from './ws.ts';

export function createExpressApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);

  // Normalize Netlify Function invocation paths so /api/* and /bot* resolve cleanly
  app.use((req, _res, next) => {
    if (req.url === '/.netlify/functions/api' || req.url === '/.netlify/functions/api/') {
      req.url = '/api';
    } else if (req.url.startsWith('/.netlify/functions/api/')) {
      const remainder = req.url.slice('/.netlify/functions/api/'.length);
      req.url = remainder.startsWith('bot') ? `/${remainder}` : `/api/${remainder}`;
    } else if (req.url.startsWith('/.netlify/functions/api?')) {
      req.url = `/api${req.url.slice('/.netlify/functions/api'.length)}`;
    }

    // Allow /bot/<TOKEN>/<METHOD> as an alias for /bot<TOKEN>/<METHOD>
    if (/^\/bot\/\d{6,16}:/.test(req.url)) {
      req.url = req.url.replace(/^\/bot\//, '/bot');
    }

    next();
  });

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.use('/api', async (req, _res, next) => {
    if (req.path !== '/health') {
      await ensureRtdbReady();
      if (!req.path.startsWith('/uploads/')) {
        const isBotApiCall = /^\/bot\d{6,16}:[A-Za-z0-9_-]{10,64}\/[A-Za-z0-9_]+\/?$/.test(req.path);
        await syncLatestFromRtdbIfStale(isBotApiCall ? 0 : undefined);
      }
    }
    next();
  });

  const botApiMiddleware = createBotApiMiddleware({ emitToUser, emitToUsers });

  // Mount Telegram-style Bot API: /bot<TOKEN>/<METHOD>
  app.use(async (req, res, next) => {
    if (/^\/bot\d{6,16}:[A-Za-z0-9_-]{10,64}\/[A-Za-z0-9_]+\/?$/.test(req.path)) {
      await ensureRtdbReady();
      await syncLatestFromRtdbIfStale(0);
      botApiMiddleware(req, res, next);
      return;
    }
    next();
  });

  // Browser visit to /bot or /bot/ redirects to bot documentation
  app.get(['/bot', '/bot/'], (_req, res) => {
    res.redirect(302, '/docs/bots');
  });

  // If a browser visits /bot/:username, redirect gracefully to /b/:username
  app.get('/bot/:username', (req, res) => {
    res.redirect(301, `/b/${encodeURIComponent(req.params.username)}`);
  });

  // Root API info endpoint for browser visits to /api
  app.get(['/api', '/api/'], (_req, res) => {
    res.json({
      ok: true,
      service: 'ChatBoat API',
      health: '/api/health',
      botApi: '/bot<TOKEN>/<METHOD>',
      docs: '/docs/bots',
      status: 'online',
    });
  });

  app.use(attachAuth);
  app.use('/api', createApiRouter());

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(status).json({ error: message });
  });

  return app;
}
