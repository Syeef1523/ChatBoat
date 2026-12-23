import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { attachAuth } from './middleware.ts';
import { createApiRouter } from './routes.ts';
import { ensureRtdbReady, syncLatestFromRtdbIfStale } from './store.ts';
import { createBotApiMiddleware } from './bots.ts';
import { emitToUser, emitToUsers } from './ws.ts';

const BOT_API_PATH_RE = /^\/bot\d{6,16}:[A-Za-z0-9_-]{10,64}\/[A-Za-z0-9_]+\/?$/;

export function createExpressApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);

  // Normalize /bot/<TOKEN>/<METHOD> alias to canonical /bot<TOKEN>/<METHOD>
  app.use((req, _res, next) => {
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
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-ChatBoat-Bot-Api-Secret-Token'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '86400');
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
        const isRead = req.method === 'GET' || req.method === 'HEAD';
        await syncLatestFromRtdbIfStale(isRead ? 600 : 0);
      }
    }
    next();
  });

  const botApiMiddleware = createBotApiMiddleware({ emitToUser, emitToUsers });

  // Mount Telegram-style Bot API exclusively at /bot<TOKEN>/<METHOD>
  app.use(async (req, res, next) => {
    if (BOT_API_PATH_RE.test(req.path)) {
      await ensureRtdbReady();
      await syncLatestFromRtdbIfStale(0);
      botApiMiddleware(req, res, next);
      return;
    }
    next();
  });

  // Browser visits to /bot redirect to bot documentation
  app.get(['/bot', '/bot/'], (_req, res) => {
    res.redirect(302, '/docs/bots');
  });

  // Browser visits to /bot/:username redirect to /b/:username
  app.get('/bot/:username', (req, res) => {
    res.redirect(301, `/b/${encodeURIComponent(req.params.username)}`);
  });

  // Root API status endpoint for /api browser visits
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
