import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { attachAuth } from './middleware.ts';
import { createApiRouter } from './routes.ts';
import { ensureRtdbReady, syncLatestFromRtdbIfStale } from './store.ts';

export function createExpressApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);

  // Normalize Netlify Function invocation paths so both /api/* and /.netlify/functions/api/* resolve identically
  app.use((req, _res, next) => {
    if (req.url === '/.netlify/functions/api') {
      req.url = '/api';
    } else if (req.url.startsWith('/.netlify/functions/api/')) {
      req.url = `/api${req.url.slice('/.netlify/functions/api'.length)}`;
    } else if (req.url.startsWith('/.netlify/functions/api?')) {
      req.url = `/api${req.url.slice('/.netlify/functions/api'.length)}`;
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
    await ensureRtdbReady();
    if (!req.path.startsWith('/uploads/') && req.path !== '/health') {
      await syncLatestFromRtdbIfStale();
    }
    next();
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
